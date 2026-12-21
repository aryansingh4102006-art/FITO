import { describe, expect, it } from 'vitest';
import { createLogger, REDACTED, scrubText, type LogRecord } from '@/server/log/logger';

function capture(level: Parameters<typeof createLogger>[0]['level'], includeStacks = false) {
  const records: LogRecord[] = [];
  const logger = createLogger({ level, sink: (r) => records.push(r), includeStacks });
  return { logger, records };
}

describe('logger', () => {
  it('writes structured records with time, level and message', () => {
    const { logger, records } = capture('debug');
    logger.info('request', { status: 200, durationMs: 12 });
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      level: 'info',
      msg: 'request',
      status: 200,
      durationMs: 12,
    });
    expect(Date.parse(records[0]!.time)).not.toBeNaN();
  });

  it('drops records below the configured level, and writes nothing when silent', () => {
    const warn = capture('warn');
    warn.logger.debug('d');
    warn.logger.info('i');
    warn.logger.warn('w');
    warn.logger.error('e');
    expect(warn.records.map((r) => r.level)).toEqual(['warn', 'error']);

    const silent = capture('silent');
    silent.logger.error('e');
    expect(silent.records).toEqual([]);
  });

  it('adds child fields such as the request id to every record', () => {
    const { logger, records } = capture('info');
    logger.child({ requestId: 'req-9' }).info('hello', { path: '/api/v1/me' });
    expect(records[0]).toMatchObject({ requestId: 'req-9', path: '/api/v1/me' });
  });

  it('redacts credentials, contact details and health values at any depth', () => {
    const { logger, records } = capture('info');
    logger.info('payload', {
      password: 'hunter2',
      headers: { Authorization: 'Bearer abc', 'x-request-id': 'r1' },
      user: { email: 'a@b.co', profile: { weightKg: 82.5, heightCm: 180, birthYear: 1990 } },
      refreshToken: 'tok',
      photoUrl: 'https://bucket/x.jpg',
      items: [{ kcal: 500, name: 'Oats' }],
    });
    const record = records[0] as Record<string, unknown>;
    expect(record).toMatchObject({
      password: REDACTED,
      headers: { Authorization: REDACTED, 'x-request-id': 'r1' },
      user: {
        email: REDACTED,
        profile: { weightKg: REDACTED, heightCm: REDACTED, birthYear: REDACTED },
      },
      refreshToken: REDACTED,
      photoUrl: REDACTED,
      items: [{ kcal: REDACTED, name: 'Oats' }],
    });
    const text = JSON.stringify(record);
    for (const secret of ['hunter2', 'abc', 'a@b.co', '82.5', 'bucket'])
      expect(text).not.toContain(secret);
  });

  it('scrubs connection strings, bearer tokens and JWTs from messages and errors', () => {
    const jwt = 'eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJl';
    expect(scrubText(`connect mongodb+srv://u:p@h.net/db failed`)).toBe(
      'connect mongodb://[redacted] failed',
    );
    expect(scrubText(`header Bearer abc.def-123`)).toBe('header Bearer [redacted]');
    expect(scrubText(`token ${jwt}`)).toBe('token [redacted-jwt]');
    // Both Google API key shapes (synthetic values).
    expect(scrubText(`key AIza${'a1_-'.repeat(9)}b failed`)).toBe('key [redacted-api-key] failed');
    expect(scrubText(`key AQ.${'Ab3_dE-9f'.repeat(5)} failed`)).toBe(
      'key [redacted-api-key] failed',
    );

    const { logger, records } = capture('error', true);
    logger.error(`boom mongodb://admin:pw@10.0.0.1`, {
      error: new Error('getaddrinfo mongodb+srv://admin:pw@cluster.example.net'),
    });
    const text = JSON.stringify(records[0]);
    expect(text).not.toContain('admin:pw');
    expect(records[0]).toMatchObject({ error: { name: 'Error' } });
    expect(records[0]?.error).toHaveProperty('stack');
  });

  it('omits error stacks unless enabled', () => {
    const { logger, records } = capture('error', false);
    logger.error('failed', { error: new Error('x') });
    expect(records[0]).toMatchObject({ error: { name: 'Error', message: 'x' } });
    expect(records[0]?.error).not.toHaveProperty('stack');
  });
});
