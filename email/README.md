# @turnwrk/email

Transactional email for the turnwrk app suite (`dispatch`, `restock`).
Sends through Amazon SES (v2 HTTP API, SigV4-signed with `aws4fetch`) and ships React Email templates so every app sends
identical-looking mail.

## Consumption

Add as a file dependency in the consumer's `package.json`:

```json
"dependencies": {
  "@turnwrk/email": "file:./packages/email"
}
```

Vendor a copy of this package into the consumer's `packages/email/` (mirrors
the `@turnwrk/shared` pattern). The canonical source lives at
`/home/alan/turnwrk.com/email/`.

## Sending

```ts
import { sendEmail } from '@turnwrk/email';

await sendEmail({
  to: 'user@example.com',
  template: 'invite',
  data: {
    code: 'ABC123',
    orgName: 'Sunset Inn',
    inviterName: 'Alan',
    acceptUrl: 'https://cmms.turnwrk.com/invite/ABC123',
  },
  idempotencyKey: `invite:${inviteId}`,
});

// Magic-link sign-in (delivered via Admin SDK + SES, not Firebase mailer)
await sendEmail({
  to: 'user@example.com',
  template: 'magic-link',
  data: {
    signInUrl: 'https://cmms.turnwrk.com/login?...',
    appName: 'Hostfix',
    expiresInMinutes: 60,
  },
  idempotencyKey: `magiclink:${email}:${minuteBucket}`,
});
```

If the SES keys are unset, `sendEmail` logs to the console and returns a
fake message id — local dev works without secrets. SES has no idempotency
key, so `sendEmail` keeps its own: with an `idempotencyKey` it first claims
`emailSends/<sha256(K_SERVICE, key)>` in Firestore through the host's
already-initialized firebase-admin app (the key is scoped to the Cloud Run
service, since dispatch and restock share the turnwrk Firestore) and sends at most once per key within 24h; a failed send
releases the claim. A repeat returns `{ id, deduplicated: true }`. With no
firebase-admin app it logs a warning and sends without the guard. The
collection needs a Firestore TTL policy on `expiresAt`.

`sendSesEmail({ from, to, subject, html, text?, replyTo? })` is the bare
transport, and `sendSesEmailOnce(message, idempotencyKey?)` the same with the
guard, for mail that has no template here.

## SES configuration set

Every send names the app's SES configuration set (`ConfigurationSetName`),
and each app's IAM user may use only its own. The app sets it in code, once,
from Next's `instrumentation.ts`:

```ts
export const EMAIL_CONFIGURATION_SET = 'cmms';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { configureEmail } = await import('@turnwrk/email');
    configureEmail({ configurationSetName: EMAIL_CONFIGURATION_SET });
  }
}
```

A real send without it throws. The simulated (no SES keys) path does not need it.

## Required env vars

| Var               | Purpose                                          |
|-------------------|--------------------------------------------------|
| `SES_ACCESS_KEY_ID` | IAM access key allowed `ses:SendEmail` (us-east-1) |
| `SES_SECRET_ACCESS_KEY` | Its secret key                               |
| `EMAIL_FROM`      | Default `From:` address (e.g. `noreply@turnwrk.com`) |
| `EMAIL_REPLY_TO`  | Optional `Reply-To:` (e.g. `support@turnwrk.com`)    |

## Templates

Templates live in `src/templates/` as React Email components. Preview them
locally:

```sh
npm run preview
```

| Template | Purpose |
|----------|---------|
| `invite` | Org invite with accept link + manual code |
| `password-reset` | Branded password reset (Admin SDK link + SES) |
| `magic-link` | Branded email-link sign-in (Admin SDK link + SES) |
| `estimate` | Work-order estimate to property owner |
| `clean-notification` | Customer booking/invoice/hold emails |

To add a template:

1. Create `src/templates/<name>.tsx` — default-export a React component, also
   export a `subject(data)` function.
2. Register it in `src/templates/index.ts` and add the data shape to the
   `Templates` map in `src/types.ts`.

## What does NOT live here

- App-specific business logic (work-order email triggers, etc.) — those live
  in the calling API route.
- Audit logging (Firestore writes) — `sendEmail` returns the SES message id;
  callers log if they want.
- Webhook handlers — bounce/complaint webhooks live in the consuming app.
