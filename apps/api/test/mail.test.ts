import { afterAll, describe, expect, it, vi } from 'vitest';
import { consoleMailer, getMailer } from '@/server/mail/mailer';
import {
  passwordChangedEmail,
  passwordResetEmail,
  verificationEmail,
} from '@/server/mail/templates';
import { useServerEnv } from './helpers/env';

afterAll(() => useServerEnv({}));

describe('mailer selection', () => {
  it('uses SMTP when configured and the console mailer otherwise', async () => {
    await useServerEnv({
      SMTP_URL: 'smtps://user:pass@smtp.example.com:465',
      EMAIL_FROM: 'FITO <no-reply@example.com>',
    });
    expect(getMailer().kind).toBe('smtp');

    await useServerEnv({});
    expect(getMailer().kind).toBe('console');
  });

  it('prints development emails, marked as not sent', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await consoleMailer.send(verificationEmail('a@example.com', '123456'));
    const printed = String(log.mock.calls[0]?.[0]);
    log.mockRestore();
    expect(printed).toContain('NOT SENT');
    expect(printed).toContain('123456');
  });
});

describe('templates', () => {
  it('puts the code in the text and HTML bodies, not in the subject', () => {
    for (const message of [
      verificationEmail('a@example.com', '042195'),
      passwordResetEmail('a@example.com', '042195'),
    ]) {
      expect(message.text).toContain('042195');
      expect(message.html).toContain('042195');
      expect(message.subject).not.toContain('042195');
      expect(message.text).toContain('15 minutes');
      expect(message.html).not.toMatch(/<img|https?:\/\//);
    }
    expect(passwordChangedEmail('a@example.com').text).toContain('signed out');
  });

  it('escapes HTML in every interpolated value', () => {
    expect(verificationEmail('a@example.com', '<b>1</b>').html).not.toContain('<b>1</b>');
  });
});
