/**
 * Server environment, validated with Zod (ARCHITECTURE.md §4.1, security requirement S2).
 *
 * - Invalid or missing variables stop the server at boot (see src/instrumentation.ts).
 * - Error messages name the offending variables but never echo their values, which may be secrets.
 * - MONGODB_URI is required in production. In development and test it may be absent, in which
 *   case database-backed features report `not_configured` instead of pretending to work.
 *
 * Imported by the deploy-time index script, which Node runs with type stripping, so relative
 * imports in this file (and its imports) carry explicit `.ts` extensions.
 */
import { createPrivateKey, type KeyObject } from 'node:crypto';
import { z } from 'zod';

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

const nodeEnvSchema = z.enum(['development', 'test', 'production']);
export type NodeEnv = z.infer<typeof nodeEnvSchema>;

/** Treat `FOO=` (empty string) the same as an unset variable. */
const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().optional(),
);

const mongoUriSchema = z
  .string()
  .regex(/^mongodb(\+srv)?:\/\/\S+$/, 'must be a mongodb:// or mongodb+srv:// connection string');

/** MongoDB database names: no spaces or the characters /\."$ and at most 63 bytes. */
const dbNameSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[A-Za-z0-9_-]+$/, 'may contain only letters, digits, "_" and "-"');

/** Ed25519 private key for signing access tokens: base64 of the PKCS#8 DER encoding. */
const jwtPrivateKeySchema = z.string().transform((value, ctx): KeyObject => {
  try {
    const key = createPrivateKey({
      key: Buffer.from(value, 'base64'),
      format: 'der',
      type: 'pkcs8',
    });
    if (key.asymmetricKeyType === 'ed25519') return key;
  } catch {
    // Fall through to the issue below. The parse error can quote key bytes, so it is dropped.
  }
  ctx.addIssue({
    code: 'custom',
    message: 'must be a base64-encoded PKCS#8 Ed25519 private key (npm run auth:keys)',
  });
  return z.NEVER;
});

/** HMAC key for one-time codes: base64, at least 32 bytes once decoded. */
const codeSecretSchema = z.string().transform((value, ctx): Buffer => {
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length >= 32) return bytes;
  ctx.addIssue({
    code: 'custom',
    message: 'must be base64 of at least 32 random bytes (npm run auth:keys)',
  });
  return z.NEVER;
});

/** AES-256 key for private photos at rest: base64 of exactly 32 random bytes. */
const mediaKeySchema = z.string().transform((value, ctx): Buffer => {
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length === 32) return bytes;
  ctx.addIssue({
    code: 'custom',
    message: 'must be base64 of exactly 32 random bytes (npm run media:key)',
  });
  return z.NEVER;
});

const smtpUrlSchema = z.string().regex(/^smtps?:\/\/\S+$/, 'must be an smtp:// or smtps:// URL');

/** Gemini API key (server-only, never logged). Google keys are 39 characters; allow other formats. */
/**
 * Google AI Studio key shapes. Standard API keys are "AIza" + 35 URL-safe characters. Since
 * 28 May 2026 AI Studio creates "authorization (auth) keys", which look like "AQ." followed by
 * URL-safe characters; Google documents no fixed length, so a generous range is allowed. Both
 * are sent the same way (the x-goog-api-key header). Anything else is refused at boot.
 */
export const GEMINI_API_KEY_PATTERNS = {
  standard: /^AIza[A-Za-z0-9_-]{35}$/,
  auth: /^AQ\.[A-Za-z0-9_-]{20,200}$/,
} as const;

export function isGeminiApiKey(value: string): boolean {
  return Object.values(GEMINI_API_KEY_PATTERNS).some((pattern) => pattern.test(value));
}

const geminiApiKeySchema = z
  .string()
  .refine(
    isGeminiApiKey,
    'must be a Google AI Studio API key: a standard key ("AIza...") or an auth key ("AQ....")',
  );

/** A Gemini model id, e.g. gemini-3.6-flash. */
const geminiModelSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9.-]{2,63}$/, 'must be a Gemini model id such as gemini-3.6-flash');

/** The food scanner's default model: a stable, fast multimodal Flash model. */
export const DEFAULT_FOOD_SCAN_MODEL = 'gemini-3.6-flash';

const booleanFlag = z.enum(['true', 'false']).transform((value) => value === 'true');

const rawEnvSchema = z.object({
  NODE_ENV: z.preprocess(
    (value) => (value === undefined || value === '' ? 'development' : value),
    nodeEnvSchema,
  ),
  MONGODB_URI: optionalString.pipe(mongoUriSchema.optional()),
  MONGODB_DB_NAME: optionalString.pipe(dbNameSchema.optional()),
  LOG_LEVEL: optionalString.pipe(z.enum(LOG_LEVELS).optional()),
  JWT_PRIVATE_KEY: optionalString.pipe(jwtPrivateKeySchema.optional()),
  AUTH_CODE_SECRET: optionalString.pipe(codeSecretSchema.optional()),
  SMTP_URL: optionalString.pipe(smtpUrlSchema.optional()),
  EMAIL_FROM: optionalString.pipe(z.string().min(3).max(200).optional()),
  TRUST_PROXY: optionalString.pipe(booleanFlag.optional()),
  GEMINI_API_KEY: optionalString.pipe(geminiApiKeySchema.optional()),
  GEMINI_MODEL_FOOD_SCAN: optionalString.pipe(geminiModelSchema.optional()),
  GEMINI_MODEL_BODY_SCAN: optionalString.pipe(geminiModelSchema.optional()),
  MEDIA_ENCRYPTION_KEY: optionalString.pipe(mediaKeySchema.optional()),
});

export interface ServerEnv {
  nodeEnv: NodeEnv;
  isProduction: boolean;
  mongo: { uri: string; dbName: string } | null;
  logLevel: LogLevel;
  /** Signing and code keys. Null in development until `npm run auth:keys` output is added. */
  auth: { jwtPrivateKey: KeyObject; codeSecret: Buffer } | null;
  /** Outgoing email over SMTP. Null in development, where emails go to the console instead. */
  mail: { smtpUrl: string; from: string } | null;
  /** Trust X-Forwarded-For for the client IP. Only behind a proxy that sets it. */
  trustProxy: boolean;
  /**
   * Gemini, for the AI features. Null when GEMINI_API_KEY is not set: those features then answer
   * AI_UNAVAILABLE (503) and say so. There is no fallback or sample output.
   */
  ai: { apiKey: string; foodScanModel: string; bodyScanModel: string } | null;
  /**
   * Encryption for private progress photos. Null when MEDIA_ENCRYPTION_KEY is not set: photo
   * uploads then answer SERVICE_UNAVAILABLE (503); nothing is ever stored unencrypted.
   */
  media: { encryptionKey: Buffer } | null;
}

export class EnvValidationError extends Error {
  // A plain field, not a parameter property: Node's type stripping does not support those.
  readonly issues: { variable: string; problem: string }[];

  constructor(issues: { variable: string; problem: string }[]) {
    super(
      `Invalid server environment: ${issues.map((i) => `${i.variable} ${i.problem}`).join('; ')}`,
    );
    this.issues = issues;
    this.name = 'EnvValidationError';
  }
}

const DEFAULT_DB_NAME: Record<Exclude<NodeEnv, 'production'>, string> = {
  development: 'fito_dev',
  test: 'fito_test',
};

/** Parses an environment object. Pure: does not read or cache `process.env`. */
export function parseEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = rawEnvSchema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((issue) => ({
        variable: String(issue.path[0] ?? 'environment'),
        // Zod's messages describe the rule, not the received value, so they are safe to show.
        problem: issue.message,
      })),
    );
  }

  const raw = result.data;
  const isProduction = raw.NODE_ENV === 'production';
  const missing: { variable: string; problem: string }[] = [];

  if (isProduction) {
    for (const variable of [
      'MONGODB_URI',
      'MONGODB_DB_NAME',
      'JWT_PRIVATE_KEY',
      'AUTH_CODE_SECRET',
      'SMTP_URL',
      'EMAIL_FROM',
    ] as const) {
      if (raw[variable] === undefined)
        missing.push({ variable, problem: 'is required in production' });
    }
  }
  // Half a configuration is a mistake, not an opt-out: both values of a pair must be set.
  const pairs = [
    ['JWT_PRIVATE_KEY', 'AUTH_CODE_SECRET'],
    ['SMTP_URL', 'EMAIL_FROM'],
  ] as const;
  for (const [a, b] of pairs) {
    if (!isProduction && (raw[a] === undefined) !== (raw[b] === undefined)) {
      const absent = raw[a] === undefined ? a : b;
      missing.push({
        variable: absent,
        problem: `must be set together with ${absent === a ? b : a}`,
      });
    }
  }
  if (missing.length > 0) throw new EnvValidationError(missing);

  const dbName =
    raw.MONGODB_DB_NAME ??
    (raw.NODE_ENV === 'production' ? undefined : DEFAULT_DB_NAME[raw.NODE_ENV]);

  return {
    nodeEnv: raw.NODE_ENV,
    isProduction,
    mongo: raw.MONGODB_URI && dbName ? { uri: raw.MONGODB_URI, dbName } : null,
    logLevel: raw.LOG_LEVEL ?? (raw.NODE_ENV === 'test' ? 'silent' : 'info'),
    auth:
      raw.JWT_PRIVATE_KEY && raw.AUTH_CODE_SECRET
        ? { jwtPrivateKey: raw.JWT_PRIVATE_KEY, codeSecret: raw.AUTH_CODE_SECRET }
        : null,
    mail: raw.SMTP_URL && raw.EMAIL_FROM ? { smtpUrl: raw.SMTP_URL, from: raw.EMAIL_FROM } : null,
    trustProxy: raw.TRUST_PROXY ?? false,
    ai: raw.GEMINI_API_KEY
      ? {
          apiKey: raw.GEMINI_API_KEY,
          foodScanModel: raw.GEMINI_MODEL_FOOD_SCAN ?? DEFAULT_FOOD_SCAN_MODEL,
          // Defaults to the food scanner's model, so one setting covers both.
          bodyScanModel:
            raw.GEMINI_MODEL_BODY_SCAN ?? raw.GEMINI_MODEL_FOOD_SCAN ?? DEFAULT_FOOD_SCAN_MODEL,
        }
      : null,
    media: raw.MEDIA_ENCRYPTION_KEY ? { encryptionKey: raw.MEDIA_ENCRYPTION_KEY } : null,
  };
}

let cached: ServerEnv | undefined;

/** The validated environment of this process, parsed once. Throws EnvValidationError if invalid. */
export function getEnv(): ServerEnv {
  cached ??= Object.freeze(parseEnv(process.env));
  return cached;
}

/** Test helper: forget the cached environment so the next getEnv() re-reads process.env. */
export function resetEnvCache(): void {
  cached = undefined;
}
