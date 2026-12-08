import { AwsClient } from 'aws4fetch';

// Amazon SES v2 SendEmail over HTTPS, signed with SigV4 (PWMKT-714).
const SES_REGION = 'us-east-1';
export const SES_SEND_URL = `https://email.${SES_REGION}.amazonaws.com/v2/email/outbound-emails`;

export type EmailMessage = {
  from: string;
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string | string[];
};

const list = (v: string | string[]) => (Array.isArray(v) ? v : [v]);

export function isEmailConfigured(): boolean {
  return Boolean(process.env.SES_ACCESS_KEY_ID && process.env.SES_SECRET_ACCESS_KEY);
}

// Each app sends with its own SES configuration set, named in its own code with
// configureEmail() from instrumentation.ts. Kept on globalThis because Next
// bundles instrumentation and each route separately, so a module variable set
// in one bundle is not seen by another.
const CONFIGURATION_SET = Symbol.for('@turnwrk/email.configurationSetName');
type ConfigHolder = { [CONFIGURATION_SET]?: string };

export function configureEmail({ configurationSetName }: { configurationSetName: string }): void {
  (globalThis as ConfigHolder)[CONFIGURATION_SET] = configurationSetName;
}

function configurationSetName(): string {
  const name = (globalThis as ConfigHolder)[CONFIGURATION_SET];
  if (!name) {
    throw new Error('@turnwrk/email: no SES configuration set; call configureEmail() from instrumentation.ts');
  }
  return name;
}

/** The SES v2 SendEmail request body for one message. */
export function buildSesRequest(
  { from, to, subject, html, text, replyTo }: EmailMessage,
  configurationSet: string,
) {
  return {
    FromEmailAddress: from,
    Destination: { ToAddresses: list(to) },
    ...(replyTo ? { ReplyToAddresses: list(replyTo) } : {}),
    Content: {
      Simple: {
        Subject: { Data: subject },
        Body: { Html: { Data: html }, ...(text ? { Text: { Data: text } } : {}) },
      },
    },
    ConfigurationSetName: configurationSet,
  };
}

// Built on first send, not at import: AwsClient throws without credentials, and
// Next imports route modules at build time, where the secrets are not set.
let cached: AwsClient | null = null;
function getSes(): AwsClient {
  if (!cached) {
    const accessKeyId = process.env.SES_ACCESS_KEY_ID;
    const secretAccessKey = process.env.SES_SECRET_ACCESS_KEY;
    if (!accessKeyId || !secretAccessKey) {
      throw new Error('SES_ACCESS_KEY_ID / SES_SECRET_ACCESS_KEY not set');
    }
    cached = new AwsClient({ accessKeyId, secretAccessKey, region: SES_REGION, service: 'ses' });
  }
  return cached;
}

/**
 * Sends one email through SES. Throws on any non-2xx with the status and SES's
 * message. No dedupe here: sendSesEmailOnce (idempotency.ts) adds it.
 */
export async function sendSesEmail(message: EmailMessage): Promise<{ messageId: string }> {
  const body = JSON.stringify(buildSesRequest(message, configurationSetName()));
  const res = await getSes().fetch(SES_SEND_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  const raw = await res.text();
  if (!res.ok) {
    let detail = raw;
    try {
      detail = JSON.parse(raw).message ?? raw;
    } catch {
      // not JSON: keep the raw text
    }
    throw new Error(`SES ${res.status}: ${detail}`);
  }
  const messageId: unknown = JSON.parse(raw).MessageId;
  if (typeof messageId !== 'string' || !messageId) throw new Error('SES send returned no message id');
  return { messageId };
}

export function getDefaultFrom(): string {
  return process.env.EMAIL_FROM ?? 'noreply@turnwrk.com';
}

export function getDefaultReplyTo(): string | undefined {
  return process.env.EMAIL_REPLY_TO || undefined;
}
