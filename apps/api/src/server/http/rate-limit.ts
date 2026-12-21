/**
 * Fixed-window rate limits stored in MongoDB (security requirement S6), so limits hold across
 * every server instance. Counters are keyed by a hash of limiter, subject and window, so the
 * collection never holds raw IP addresses or emails, and a TTL index removes old windows.
 */
import { createHash } from 'node:crypto';
import { MongoServerError, type Db } from 'mongodb';
import { getCollections } from '@/server/db/collections';
import { AppError } from './errors';

export interface RateLimitRule {
  /** Stable identifier, e.g. "login:email". Part of the counter key. */
  name: string;
  limit: number;
  windowSeconds: number;
}

function counterKey(rule: RateLimitRule, subject: string, windowIndex: number): string {
  return createHash('sha256')
    .update(`${rule.name}\u0000${subject}\u0000${windowIndex}`)
    .digest('hex');
}

/** Counts one attempt for `subject` and throws RATE_LIMITED (429, Retry-After) when over the limit. */
export async function enforceRateLimit(
  db: Db,
  rule: RateLimitRule,
  subject: string,
  now: Date = new Date(),
): Promise<void> {
  const windowMs = rule.windowSeconds * 1000;
  const windowIndex = Math.floor(now.getTime() / windowMs);
  const windowEnd = new Date((windowIndex + 1) * windowMs);
  const key = counterKey(rule, subject, windowIndex);
  const { rateLimits } = getCollections(db);

  const increment = () =>
    rateLimits.findOneAndUpdate(
      { _id: key },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: windowEnd } },
      { upsert: true, returnDocument: 'after' },
    );

  let counter;
  try {
    counter = await increment();
  } catch (error) {
    // Two first requests in the same window can race on the upsert. The loser retries once.
    if (!(error instanceof MongoServerError && error.code === 11000)) throw error;
    counter = await increment();
  }

  if (counter && counter.count > rule.limit) {
    const retryAfter = Math.max(1, Math.ceil((windowEnd.getTime() - now.getTime()) / 1000));
    const minutes = Math.ceil(retryAfter / 60);
    throw new AppError(
      'RATE_LIMITED',
      `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      undefined,
      { 'Retry-After': String(retryAfter) },
    );
  }
}

/**
 * The caller's IP, or null when it cannot be trusted. X-Forwarded-For is read only when
 * TRUST_PROXY=true (behind a proxy that overwrites it); otherwise any client could forge it.
 * IP-based limits are skipped when this is null, so unrelated users never share one bucket.
 */
export function clientIp(req: Request, trustProxy: boolean): string | null {
  if (!trustProxy) return null;
  const first = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return first && first.length <= 64 ? first : null;
}
