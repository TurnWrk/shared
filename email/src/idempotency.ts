import { createHash } from 'node:crypto';
import { getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { sendSesEmail, type EmailMessage } from './client.js';

/**
 * At-most-once sends per idempotencyKey for 24h (PWMKT-714), replacing Resend's
 * Idempotency-Key. A send claims `emailSends/<sha256(scope, key)>` with create(), which
 * is atomic across instances; a failed send deletes the claim so a retry can send.
 * The collection is server-only (the rules' deny-all covers it) and expires
 * through a Firestore TTL policy on `expiresAt`.
 */
export const EMAIL_SENDS_COLLECTION = 'emailSends';
const CLAIM_TTL_MS = 24 * 60 * 60 * 1000;

// dispatch and restock share the turnwrk Firestore and both build keys like
// `magiclink:<email>:<minute>`, so a key is scoped to the sending service.
// K_SERVICE is the Cloud Run service (= App Hosting backend id), set by the platform.
const keyScope = () => process.env.K_SERVICE || 'local';
export const emailSendDocId = (idempotencyKey: string) =>
  createHash('sha256').update(`${keyScope()}\n${idempotencyKey}`).digest('hex');

export type SendClaim =
  | { kind: 'claimed'; ref: DocumentReference }
  | { kind: 'duplicate'; messageId: string | null }
  | { kind: 'unguarded' };

const isAlreadyExists = (err: unknown) => {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 6 || code === 'already-exists' || code === 'ALREADY_EXISTS';
};

// Uses the app the host already initialized (its credentials and project), and
// never initializes one itself: a default app here would shadow the host's.
function store() {
  const app = getApps()[0];
  return app ? getFirestore(app) : null;
}

export async function claimSend(idempotencyKey: string, now = Date.now()): Promise<SendClaim> {
  const db = store();
  if (!db) {
    console.warn('[email] no firebase-admin app initialized: sending without idempotency');
    return { kind: 'unguarded' };
  }
  const ref = db.collection(EMAIL_SENDS_COLLECTION).doc(emailSendDocId(idempotencyKey));
  const claim = {
    status: 'sending',
    scope: keyScope(),
    createdAt: Timestamp.fromMillis(now),
    expiresAt: Timestamp.fromMillis(now + CLAIM_TTL_MS),
  };
  try {
    await ref.create(claim);
    return { kind: 'claimed', ref };
  } catch (err) {
    if (!isAlreadyExists(err)) {
      console.warn('[email] idempotency claim failed: sending without idempotency', err);
      return { kind: 'unguarded' };
    }
  }
  try {
    // The key was claimed before: a live claim is a duplicate, an expired one
    // (TTL deletion lags by up to a day) is taken over.
    return await db.runTransaction(async (tx): Promise<SendClaim> => {
      const snap = await tx.get(ref);
      const data = snap.data();
      const expiresAt = data?.expiresAt as Timestamp | undefined;
      if (snap.exists && expiresAt && expiresAt.toMillis() > now) {
        return { kind: 'duplicate', messageId: typeof data?.messageId === 'string' ? data.messageId : null };
      }
      tx.set(ref, claim);
      return { kind: 'claimed', ref };
    });
  } catch (err) {
    console.warn('[email] idempotency takeover failed: sending without idempotency', err);
    return { kind: 'unguarded' };
  }
}

export async function markSent(ref: DocumentReference, messageId: string): Promise<void> {
  try {
    await ref.update({ status: 'sent', messageId, sentAt: Timestamp.now() });
  } catch (err) {
    // The mail went out and the claim still blocks a duplicate; only the id is lost.
    console.warn('[email] could not record the sent message id', err);
  }
}

export async function releaseClaim(ref: DocumentReference): Promise<void> {
  try {
    await ref.delete();
  } catch (err) {
    console.warn('[email] could not release the idempotency claim; retries wait for it to expire', err);
  }
}

/**
 * Sends through SES, at most once per idempotencyKey within 24h. Without a key
 * it is a plain send. A repeat returns `deduplicated: true` and sends nothing.
 */
export async function sendSesEmailOnce(
  message: EmailMessage,
  idempotencyKey?: string,
): Promise<{ id: string | null; deduplicated?: true }> {
  const claim = idempotencyKey ? await claimSend(idempotencyKey) : null;
  if (claim?.kind === 'duplicate') {
    console.log(`[email] "${message.subject}" already sent under this idempotencyKey: skipped`);
    return { id: claim.messageId, deduplicated: true };
  }
  let messageId: string;
  try {
    ({ messageId } = await sendSesEmail(message));
  } catch (err) {
    if (claim?.kind === 'claimed') await releaseClaim(claim.ref);
    throw err;
  }
  if (claim?.kind === 'claimed') await markSent(claim.ref, messageId);
  return { id: messageId };
}
