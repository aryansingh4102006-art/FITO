import { describe, expect, it } from 'vitest';
import { EnvValidationError, isGeminiApiKey, parseEnv } from '@/server/config/env';
import { generateAuthKeys } from './helpers/env';

const ATLAS_URI = 'mongodb+srv://fito-api:s3cret-pass@cluster0.example.mongodb.net/';

function parseError(source: Record<string, string | undefined>): EnvValidationError {
  try {
    parseEnv(source);
  } catch (error) {
    if (error instanceof EnvValidationError) return error;
    throw error;
  }
  throw new Error('expected parseEnv to throw');
}

describe('parseEnv', () => {
  it('defaults to development with no database configured', () => {
    expect(parseEnv({})).toEqual({
      nodeEnv: 'development',
      isProduction: false,
      mongo: null,
      logLevel: 'info',
      auth: null,
      mail: null,
      trustProxy: false,
      ai: null,
      media: null,
    });
  });

  it('accepts a 32-byte photo encryption key and rejects any other length', () => {
    const key = Buffer.alloc(32, 7).toString('base64');
    expect(parseEnv({ MEDIA_ENCRYPTION_KEY: key }).media?.encryptionKey.length).toBe(32);
    const error = parseError({ MEDIA_ENCRYPTION_KEY: Buffer.alloc(16, 7).toString('base64') });
    expect(error.issues).toEqual([
      {
        variable: 'MEDIA_ENCRYPTION_KEY',
        problem: 'must be base64 of exactly 32 random bytes (npm run media:key)',
      },
    ]);
    // The message never contains the value.
    expect(error.message).not.toContain(Buffer.alloc(16, 7).toString('base64'));
  });

  it('uses per-environment database names and a silent log under test', () => {
    expect(parseEnv({ MONGODB_URI: 'mongodb://localhost:27017' }).mongo).toEqual({
      uri: 'mongodb://localhost:27017',
      dbName: 'fito_dev',
    });
    const test = parseEnv({ NODE_ENV: 'test', MONGODB_URI: 'mongodb://localhost:27017' });
    expect(test.mongo?.dbName).toBe('fito_test');
    expect(test.logLevel).toBe('silent');
  });

  it('treats empty strings as unset', () => {
    expect(parseEnv({ MONGODB_URI: '', MONGODB_DB_NAME: ' ', LOG_LEVEL: '' })).toMatchObject({
      mongo: null,
      logLevel: 'info',
    });
  });

  it('accepts a complete production configuration', () => {
    const env = parseEnv({
      NODE_ENV: 'production',
      MONGODB_URI: ATLAS_URI,
      MONGODB_DB_NAME: 'fito',
      LOG_LEVEL: 'warn',
      ...generateAuthKeys(),
      SMTP_URL: 'smtps://apikey:secret@smtp.example.com:465',
      EMAIL_FROM: 'FITO <no-reply@example.com>',
      TRUST_PROXY: 'true',
    });
    expect(env).toMatchObject({
      nodeEnv: 'production',
      isProduction: true,
      mongo: { uri: ATLAS_URI, dbName: 'fito' },
      logLevel: 'warn',
      mail: {
        smtpUrl: 'smtps://apikey:secret@smtp.example.com:465',
        from: 'FITO <no-reply@example.com>',
      },
      trustProxy: true,
    });
    expect(env.auth?.jwtPrivateKey.asymmetricKeyType).toBe('ed25519');
    expect(env.auth?.codeSecret).toHaveLength(32);
  });

  it('refuses to start production without the database, auth and mail settings', () => {
    const error = parseError({ NODE_ENV: 'production' });
    expect(error.issues.map((i) => i.variable)).toEqual([
      'MONGODB_URI',
      'MONGODB_DB_NAME',
      'JWT_PRIVATE_KEY',
      'AUTH_CODE_SECRET',
      'SMTP_URL',
      'EMAIL_FROM',
    ]);
  });

  it('rejects malformed values and names each variable', () => {
    const error = parseError({
      NODE_ENV: 'staging',
      MONGODB_URI: 'postgres://db',
      MONGODB_DB_NAME: 'fito.prod',
      LOG_LEVEL: 'loud',
    });
    expect(error.issues.map((i) => i.variable).sort()).toEqual([
      'LOG_LEVEL',
      'MONGODB_DB_NAME',
      'MONGODB_URI',
      'NODE_ENV',
    ]);
  });

  it('never echoes a secret value in the error message', () => {
    // A URI with a password but a space in it fails validation; the password must not leak.
    const error = parseError({ MONGODB_URI: 'mongodb+srv://u:hunter2-secret@host /x' });
    expect(error.message).toContain('MONGODB_URI');
    expect(error.message).not.toContain('hunter2-secret');
    expect(JSON.stringify(error.issues)).not.toContain('hunter2-secret');
  });
});

// Synthetic keys only: built here, never real.
const URL_SAFE = 'Ab3_dE-9fGhIjK2lMnOpQrStUvWxYz01234567890abcdefghijklmnop';
const standardKey = 'AIza' + URL_SAFE.slice(0, 35); // 39 characters, like a real standard key
const authKey = 'AQ.' + URL_SAFE.slice(0, 50); // the shape of a newer AI Studio auth key

describe('GEMINI_API_KEY', () => {
  it('accepts standard "AIza" keys and newer "AQ." auth keys, and configures the AI client', () => {
    for (const key of [standardKey, authKey, 'AQ.' + 'a'.repeat(20), 'AQ.' + 'Z'.repeat(200)]) {
      expect(isGeminiApiKey(key)).toBe(true);
      expect(parseEnv({ GEMINI_API_KEY: key }).ai).toEqual({
        apiKey: key,
        foodScanModel: 'gemini-3.6-flash',
        bodyScanModel: 'gemini-3.6-flash',
      });
    }
  });

  it('lets the body scanner use its own model, defaulting to the food-scan model', () => {
    const env = { GEMINI_API_KEY: standardKey, GEMINI_MODEL_FOOD_SCAN: 'gemini-3.6-pro' };
    expect(parseEnv(env).ai?.bodyScanModel).toBe('gemini-3.6-pro');
    expect(parseEnv({ ...env, GEMINI_MODEL_BODY_SCAN: 'gemini-3.7-flash' }).ai?.bodyScanModel).toBe(
      'gemini-3.7-flash',
    );
  });

  it('rejects anything that is not one of those shapes', () => {
    const invalid = [
      'a-random-non-empty-string-value', // the old catch-all would have taken this
      'x'.repeat(40),
      'AIza' + URL_SAFE.slice(0, 34), // one short
      'AIza' + URL_SAFE.slice(0, 36), // one long
      'aiza' + URL_SAFE.slice(0, 35), // prefix is case-sensitive
      'AIza' + URL_SAFE.slice(0, 34) + '.', // "." is not allowed in standard keys
      'AQ' + URL_SAFE.slice(0, 50), // missing the dot
      'AQ.' + 'a'.repeat(19), // too short
      'AQ.' + 'a'.repeat(201), // too long
      'AQ.' + URL_SAFE.slice(0, 30) + '.' + URL_SAFE.slice(0, 10), // a second dot
      'AQ.' + URL_SAFE.slice(0, 15) + ' ' + URL_SAFE.slice(0, 15), // whitespace inside
      'AQ.' + URL_SAFE.slice(0, 30) + '/+', // characters outside the URL-safe set
      '"' + authKey + '"', // quoted
      'Bearer ' + authKey,
      'your-gemini-api-key-here',
    ];
    for (const key of invalid) {
      expect(isGeminiApiKey(key), key).toBe(false);
      expect(parseError({ GEMINI_API_KEY: key }).issues.map((i) => i.variable)).toEqual([
        'GEMINI_API_KEY',
      ]);
    }
  });

  it('treats an empty key as unset (scanner off) and never echoes a rejected key', () => {
    expect(parseEnv({ GEMINI_API_KEY: '' }).ai).toBeNull();
    // Like every variable, surrounding whitespace is trimmed (e.g. a stray space after paste).
    expect(parseEnv({ GEMINI_API_KEY: ` ${authKey} ` }).ai?.apiKey).toBe(authKey);
    const nearMiss = authKey + '/';
    const error = parseError({ GEMINI_API_KEY: nearMiss });
    expect(error.message).toContain('GEMINI_API_KEY');
    expect(error.message).not.toContain(nearMiss.slice(3));
    expect(JSON.stringify(error.issues)).not.toContain(nearMiss.slice(3));
  });
});
