import { render } from '@react-email/render';
import {
  getDefaultFrom,
  getDefaultReplyTo,
  isEmailConfigured,
} from './client.js';
import { sendSesEmailOnce } from './idempotency.js';
import { templates } from './templates/index.js';
import type {
  SendEmailParams,
  SendEmailResult,
  TemplateName,
} from './types.js';

export async function sendEmail<T extends TemplateName>(
  params: SendEmailParams<T>,
): Promise<SendEmailResult> {
  const tmpl = templates[params.template];
  const element = tmpl.default(params.data);
  const subject = tmpl.subject(params.data);

  const [html, text] = await Promise.all([
    render(element),
    render(element, { plainText: true }),
  ]);

  const from = params.from ?? getDefaultFrom();
  const replyTo = params.replyTo ?? getDefaultReplyTo();

  if (!isEmailConfigured()) {
    const recipients = Array.isArray(params.to) ? params.to.join(', ') : params.to;
    console.log(
      `[email] (no SES credentials) would send "${subject}" to ${recipients}`,
    );
    return { id: `simulated-${Date.now()}`, simulated: true };
  }

  return sendSesEmailOnce(
    {
      from,
      to: params.to,
      subject,
      html,
      text,
      ...(replyTo ? { replyTo } : {}),
    },
    params.idempotencyKey,
  );
}
