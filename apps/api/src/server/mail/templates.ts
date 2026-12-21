/**
 * Auth email templates. Plain text first (it is what most clients preview); the HTML version
 * carries the same content. No tracking pixels and no remote images.
 */
import type { EmailMessage } from './mailer';
import { CODE_TTL_SECONDS } from '@/server/auth/codes';

const minutes = CODE_TTL_SECONDS / 60;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function html(heading: string, paragraphs: string[], code?: string): string {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`).join('');
  const codeBlock = code
    ? `<p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:0 0 16px">${escapeHtml(code)}</p>`
    : '';
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#0A0F0B;max-width:480px;margin:0 auto;padding:24px"><h1 style="font-size:22px;margin:0 0 16px">${escapeHtml(heading)}</h1>${codeBlock}${body}</body></html>`;
}

export function verificationEmail(to: string, code: string): EmailMessage {
  const lines = [
    `Enter this code in FITO to verify your email address. It expires in ${minutes} minutes.`,
    'If you did not create a FITO account, you can ignore this email.',
  ];
  return {
    to,
    subject: 'Verify your FITO email address',
    text: [`Your FITO verification code is ${code}`, '', ...lines].join('\n'),
    html: html('Verify your email', lines, code),
  };
}

export function passwordResetEmail(to: string, code: string): EmailMessage {
  const lines = [
    `Enter this code in FITO to choose a new password. It expires in ${minutes} minutes.`,
    'If you did not ask to reset your password, ignore this email. Your password stays the same.',
  ];
  return {
    to,
    subject: 'Reset your FITO password',
    text: [`Your FITO password reset code is ${code}`, '', ...lines].join('\n'),
    html: html('Reset your password', lines, code),
  };
}

export function passwordChangedEmail(to: string): EmailMessage {
  const lines = [
    'The password for your FITO account was just changed, and every device was signed out.',
    'If this was not you, reset your password straight away from the FITO sign-in screen.',
  ];
  return {
    to,
    subject: 'Your FITO password was changed',
    text: lines.join('\n\n'),
    html: html('Your password was changed', lines),
  };
}
