import { authSessionResponseSchema, type AuthSessionResponse } from '@fito/shared';
import { expect } from 'vitest';
import { POST as login } from '@/app/api/v1/auth/login/route';
import { POST as register } from '@/app/api/v1/auth/register/route';
import { setDeferred } from '@/server/http/defer';
import { createLogger, setLogger, type LogRecord } from '@/server/log/logger';
import { setMailer, type EmailMessage } from '@/server/mail/mailer';

export type Route = (req: Request) => Promise<Response>;

export const PASSWORD = 'correct horse battery';

/** Calls a route handler with a JSON body, the way Next.js would. */
export function call(
  route: Route,
  body?: unknown,
  headers: Record<string, string> = {},
  method = 'POST',
): Promise<Response> {
  return route(
    new Request('http://localhost/api/v1/test', {
      method,
      headers: body === undefined ? headers : { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

export const bearer = (accessToken: string) => ({ authorization: `Bearer ${accessToken}` });

/**
 * Captures emails, deferred tasks and log records for one test. Deferred tasks (emails sent
 * after the response) run when `flush()` is awaited.
 */
export function captureSideEffects() {
  const emails: EmailMessage[] = [];
  const logs: LogRecord[] = [];
  const pending: Promise<void>[] = [];
  setMailer({ kind: 'test', send: async (message) => void emails.push(message) });
  setDeferred((_name, task) => void pending.push(task()));
  setLogger(createLogger({ level: 'debug', sink: (r) => logs.push(r) }));
  return {
    emails,
    logs,
    flush: async () => {
      await Promise.all(pending.splice(0));
    },
  };
}

/** The 6-digit code in an email's text. */
export function codeFrom(email: EmailMessage | undefined): string {
  const code = /\b(\d{6})\b/.exec(email?.text ?? '')?.[1];
  if (!code) throw new Error('no code in email');
  return code;
}

export async function registerUser(
  email = 'lifter@example.com',
  password = PASSWORD,
): Promise<AuthSessionResponse> {
  const res = await call(register, { email, password, acceptTerms: true });
  expect(res.status).toBe(201);
  return authSessionResponseSchema.parse(await res.json());
}

export async function loginUser(
  email = 'lifter@example.com',
  password = PASSWORD,
  headers: Record<string, string> = {},
): Promise<Response> {
  return call(login, { email, password }, headers);
}
