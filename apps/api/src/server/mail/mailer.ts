/**
 * Outgoing email. Production sends over SMTP (SMTP_URL, EMAIL_FROM), which every major provider
 * supports, so the provider can be chosen or changed without code changes.
 *
 * Development without SMTP uses the console mailer: it prints each message to the server
 * terminal, clearly marked as not sent. Env validation makes SMTP mandatory in production, so
 * the console mailer can never handle real users' mail.
 */
import nodemailer from 'nodemailer';
import { getEnv } from '@/server/config/env';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  readonly kind: 'smtp' | 'console' | 'test';
  send(message: EmailMessage): Promise<void>;
}

export function createSmtpMailer(smtpUrl: string, from: string): Mailer {
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    kind: 'smtp',
    async send(message) {
      await transport.sendMail({ from, ...message });
    },
  };
}

/** Development only: prints the message instead of sending it. */
export const consoleMailer: Mailer = {
  kind: 'console',
  async send(message) {
    // Written to the terminal directly, not through the logger, because the code is the point
    // of the message and the logger would redact it. Never used in production (see above).
    console.log(
      [
        '',
        '──── FITO development email (NOT SENT: SMTP_URL is not configured) ────',
        `To:      ${message.to}`,
        `Subject: ${message.subject}`,
        '',
        message.text,
        '────────────────────────────────────────────────────────────────────────',
        '',
      ].join('\n'),
    );
  },
};

let mailer: Mailer | undefined;

export function getMailer(): Mailer {
  if (!mailer) {
    const env = getEnv();
    mailer = env.mail ? createSmtpMailer(env.mail.smtpUrl, env.mail.from) : consoleMailer;
  }
  return mailer;
}

/** Test helper: replace the mailer (pass undefined to rebuild it from env). */
export function setMailer(next: Mailer | undefined): void {
  mailer = next;
}
