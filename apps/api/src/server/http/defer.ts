/**
 * Runs work after the response is sent (Next.js `after()`), e.g. sending an email. Keeps
 * response times independent of slow side effects, so a forgot-password request answers in the
 * same time whether or not the account exists.
 *
 * `after()` is best-effort: if the process stops first, the task is lost. For auth emails that
 * is recoverable, because every code can be requested again.
 */
import { after } from 'next/server';
import { getLogger } from '@/server/log/logger';

export type Deferred = (name: string, task: () => Promise<void>) => void;

const nextAfter: Deferred = (name, task) => {
  after(() =>
    task().catch((error: unknown) =>
      getLogger().error('Deferred task failed', { task: name, error }),
    ),
  );
};

let override: Deferred | undefined;

export const defer: Deferred = (name, task) => (override ?? nextAfter)(name, task);

/** Test helper: run or collect deferred tasks instead of handing them to Next.js. */
export function setDeferred(next: Deferred | undefined): void {
  override = next;
}
