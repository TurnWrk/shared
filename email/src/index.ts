export { sendEmail } from './send.js';
export { configureEmail, isEmailConfigured, sendSesEmail } from './client.js';
export { sendSesEmailOnce } from './idempotency.js';
export type { EmailMessage } from './client.js';
export type {
  InviteData,
  PasswordResetData,
  CleanNotificationData,
  CleanNotificationDetail,
  InvoiceData,
  InvoiceLineItem,
  OwnerPortalLinkData,
  SendEmailParams,
  SendEmailResult,
  TemplateName,
  Templates,
} from './types.js';
