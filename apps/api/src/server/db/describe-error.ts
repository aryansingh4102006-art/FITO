/**
 * Safe, useful descriptions of MongoDB failures for operators (scripts and server logs).
 *
 * Shows what is needed to fix the problem (error class, numeric code, codeName, server message,
 * the collection and index involved) and removes everything secret: the connection string and
 * each of its parts (user, password, hosts), any other URI with credentials, and the values of
 * JWT_PRIVATE_KEY, AUTH_CODE_SECRET and SMTP_URL.
 *
 * No path aliases: also imported by scripts that run under Node type stripping.
 */

export const REDACTED = '[redacted]';

/** Environment-like values to redact (process.env by default). */
export type EnvValues = Readonly<Record<string, string | undefined>>;

/** Environment variables whose values must never appear in output. */
const SECRET_ENV = ['MONGODB_URI', 'JWT_PRIVATE_KEY', 'AUTH_CODE_SECRET', 'SMTP_URL'] as const;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The literal secret strings to remove: whole values, plus the user, password and hosts of URIs. */
export function secretValues(env: EnvValues = process.env): string[] {
  const values = new Set<string>();
  for (const name of SECRET_ENV) {
    const value = env[name]?.trim();
    if (!value) continue;
    values.add(value);
    const uri = /^[a-z][a-z0-9+.-]*:\/\/(?:([^:@/]*)(?::([^@/]*))?@)?([^/?#]*)/i.exec(value);
    if (!uri) continue;
    const [, user, password, hosts] = uri;
    for (const part of [user, password]) {
      if (!part) continue;
      values.add(part);
      try {
        values.add(decodeURIComponent(part));
      } catch {
        // Not percent-encoded: the raw value is already listed.
      }
    }
    for (const host of (hosts ?? '').split(',')) {
      const name = host.replace(/:\d+$/, '');
      if (name) values.add(name);
    }
  }
  // Short fragments (e.g. a one-letter user) would mangle ordinary words; real secrets are longer.
  return [...values].filter((v) => v.length >= 4).sort((a, b) => b.length - a.length);
}

const GENERIC_PATTERNS: [RegExp, string][] = [
  // Any connection string, with or without credentials.
  [/mongodb(\+srv)?:\/\/\S+/gi, `mongodb://${REDACTED}`],
  // Credentials embedded in any other URI.
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi, `$1${REDACTED}@`],
  // Atlas and other cluster hostnames.
  [/\b[\w-]+(\.[\w-]+)*\.mongodb\.net\b/gi, REDACTED],
  // Long base64 runs (keys, secrets) that slipped through.
  [/[A-Za-z0-9+/]{40,}={0,2}/g, REDACTED],
];

/** Removes secrets from free text. */
export function redactSecrets(text: string, env: EnvValues = process.env): string {
  let out = text;
  for (const value of secretValues(env)) {
    out = out.replace(new RegExp(escapeRegExp(value), 'g'), REDACTED);
  }
  for (const [pattern, replacement] of GENERIC_PATTERNS) out = out.replace(pattern, replacement);
  return out;
}

/** An index-creation failure, with the collection it happened on. */
export class IndexApplyError extends Error {
  readonly collection: string;
  readonly indexNames: string[];
  override readonly cause: unknown;

  constructor(collection: string, indexNames: string[], cause: unknown) {
    super(`Failed to apply indexes on "${collection}"`);
    this.name = 'IndexApplyError';
    this.collection = collection;
    this.indexNames = indexNames;
    this.cause = cause;
  }
}

export interface SafeMongoError {
  name: string;
  message: string;
  code?: number | string;
  codeName?: string;
  collection?: string;
  indexes?: string[];
  /** Server-provided labels such as "TransientTransactionError". */
  labels?: string[];
}

function readField(error: object, key: string): unknown {
  return (error as Record<string, unknown>)[key];
}

/** The safe fields of any thrown value (driver errors are plain Error subclasses). */
export function describeMongoError(error: unknown, env: EnvValues = process.env): SafeMongoError {
  const context = error instanceof IndexApplyError ? error : null;
  const inner = context ? context.cause : error;
  const result: SafeMongoError = {
    name: inner instanceof Error ? inner.name : 'UnknownError',
    message: redactSecrets(inner instanceof Error ? inner.message : String(inner), env),
  };
  if (inner && typeof inner === 'object') {
    const code = readField(inner, 'code');
    if (typeof code === 'number' || typeof code === 'string') result.code = code;
    const codeName = readField(inner, 'codeName');
    if (typeof codeName === 'string') result.codeName = codeName;
    const labels = readField(inner, 'errorLabelSet');
    if (labels instanceof Set && labels.size > 0) result.labels = [...labels].map(String);
  }
  if (context) {
    result.collection = context.collection;
    result.indexes = context.indexNames;
  }
  return result;
}

/** What usually fixes each common failure. Keyed by MongoDB code or codeName. */
const HINTS: Record<string, string> = {
  '8000':
    "Atlas rejected the username or password in MONGODB_URI. Replace any <db_password> placeholder with the database user's password (percent-encode : / ? # [ ] @), and check the user under Atlas → Database Access.",
  '18': 'Authentication failed: check the username, password and authSource in MONGODB_URI.',
  '13': 'The database user lacks permission. Give it readWrite (or dbAdmin) on this database in Atlas → Database Access.',
  '85': 'An index with the same key but different options or name already exists. Compare it with src/server/db/indexes.ts; renaming or dropping that one index is a reviewed manual step. No data is affected.',
  '86': 'An index with this name already exists with a different key. Compare it with src/server/db/indexes.ts before changing either.',
  '11000':
    'A unique index cannot be built because existing documents have duplicate values. Find and resolve the duplicates first; nothing was deleted.',
  MongoServerSelectionError:
    'The cluster could not be reached: check the network, and that this IP is allowed in Atlas → Network Access.',
};

export function hintFor(error: SafeMongoError): string | undefined {
  return (error.code !== undefined ? HINTS[String(error.code)] : undefined) ?? HINTS[error.name];
}

/** One readable line per field, for terminal output. */
export function formatMongoError(error: unknown, env: EnvValues = process.env): string {
  const d = describeMongoError(error, env);
  const lines = [`  error:     ${d.name}`];
  if (d.code !== undefined) lines.push(`  code:      ${d.code}`);
  if (d.codeName) lines.push(`  codeName:  ${d.codeName}`);
  if (d.collection) lines.push(`  collection: ${d.collection}`);
  if (d.indexes?.length) lines.push(`  indexes:   ${d.indexes.join(', ')}`);
  if (d.labels?.length) lines.push(`  labels:    ${d.labels.join(', ')}`);
  lines.push(`  message:   ${d.message}`);
  const hint = hintFor(d);
  if (hint) lines.push(`  hint:      ${hint}`);
  return lines.join('\n');
}
