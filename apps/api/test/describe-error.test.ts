import { MongoServerError } from 'mongodb';
import { describe, expect, it } from 'vitest';
import {
  describeMongoError,
  formatMongoError,
  IndexApplyError,
  redactSecrets,
} from '@/server/db/describe-error';
import { INDEXES } from '@/server/db/indexes';

const ENV = {
  MONGODB_URI:
    'mongodb+srv://fito_app:S3cr%40tPass@cluster0.ab1cd.mongodb.net/?retryWrites=true&appName=Cluster0',
  JWT_PRIVATE_KEY: 'MC4CAQAwBQYDK2VwBCIEIGq0zsL3m8p0Jx1k2l9vQ7rYb5n3c1a0Z9y8X7w6V5u4',
  AUTH_CODE_SECRET: 'QpyD0+Jk3nQ1r8s7t6u5v4w3x2y1z0a9b8c7d6e5f4g=',
  SMTP_URL: 'smtps://mailer:hunter2hunter2@smtp.example.com:465',
};

function serverError(fields: Record<string, unknown>) {
  return new MongoServerError({ ...fields } as never);
}

describe('redactSecrets', () => {
  it('removes every secret value and every part of the connection string', () => {
    const leaky = [
      ENV.MONGODB_URI,
      'user fito_app with S3cr%40tPass / S3cr@tPass on cluster0.ab1cd.mongodb.net',
      ENV.JWT_PRIVATE_KEY,
      ENV.AUTH_CODE_SECRET,
      ENV.SMTP_URL,
      'smtp host smtp.example.com, password hunter2hunter2',
    ].join(' | ');
    const out = redactSecrets(leaky, ENV);
    for (const secret of [
      'fito_app',
      'S3cr%40tPass',
      'S3cr@tPass',
      'cluster0.ab1cd',
      'mongodb.net',
      ENV.JWT_PRIVATE_KEY!,
      ENV.AUTH_CODE_SECRET!,
      'hunter2hunter2',
      'mailer',
      'smtp.example.com',
    ]) {
      expect(out).not.toContain(secret);
    }
  });

  it('removes credentials and Atlas hosts even when the env does not contain them', () => {
    const out = redactSecrets(
      'mongodb://a:b@h:27017 then https://bob:pw123@x.test then shard-00.zz.mongodb.net',
      {},
    );
    expect(out).not.toMatch(/a:b@|bob:pw123|shard-00/);
  });

  it('leaves ordinary messages readable', () => {
    expect(redactSecrets('bad auth : authentication failed', ENV)).toBe(
      'bad auth : authentication failed',
    );
  });
});

describe('describeMongoError', () => {
  it('reports code, codeName, labels and the failing collection', () => {
    const cause = serverError({
      errmsg: 'Index already exists with a different name: userId_1_effectiveFrom_-1',
      code: 85,
      codeName: 'IndexOptionsConflict',
    });
    const error = new IndexApplyError('nutrition_targets', ['userId_effectiveFrom_unique'], cause);
    expect(describeMongoError(error, ENV)).toEqual({
      name: 'MongoServerError',
      message: 'Index already exists with a different name: userId_1_effectiveFrom_-1',
      code: 85,
      codeName: 'IndexOptionsConflict',
      collection: 'nutrition_targets',
      indexes: ['userId_effectiveFrom_unique'],
    });
    const text = formatMongoError(error, ENV);
    expect(text).toContain('codeName:  IndexOptionsConflict');
    expect(text).toContain('hint:');
  });

  it('explains an Atlas authentication failure without printing the URI', () => {
    const error = serverError({
      errmsg: `bad auth : authentication failed for ${ENV.MONGODB_URI}`,
      code: 8000,
      codeName: 'AtlasError',
    });
    const text = formatMongoError(error, ENV);
    expect(text).toContain('code:      8000');
    expect(text).toContain('codeName:  AtlasError');
    expect(text).toContain('<db_password>');
    expect(text).not.toContain('fito_app');
    expect(text).not.toContain('S3cr');
  });

  it('copes with non-errors', () => {
    expect(describeMongoError('boom', {})).toEqual({ name: 'UnknownError', message: 'boom' });
  });
});

describe('index definitions', () => {
  it('have unique names and unique keys within each collection', () => {
    for (const [collection, indexes] of Object.entries(INDEXES)) {
      const names = indexes.map((i) => i.name);
      const keys = indexes.map((i) => JSON.stringify(i.key));
      expect(new Set(names).size, `${collection} names`).toBe(names.length);
      expect(new Set(keys).size, `${collection} keys`).toBe(keys.length);
      expect(names.every(Boolean), `${collection} explicit names`).toBe(true);
    }
  });

  it('do not yet declare the authProviders index (it would reject a second password-only user)', () => {
    const all = Object.values(INDEXES)
      .flat()
      .map((i) => JSON.stringify(i.key));
    expect(all.some((k) => k.includes('authProviders'))).toBe(false);
  });
});
