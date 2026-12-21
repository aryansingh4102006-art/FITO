/**
 * Structured JSON logger (security requirement S10).
 *
 * Call sites should log identifiers and outcomes only. Redaction below is a second line of
 * defence: values under sensitive keys are replaced, and secrets that look like connection
 * strings, bearer tokens or JWTs are scrubbed from free text such as error messages.
 */
import { getEnv, type LogLevel } from '@/server/config/env';

export type LogFields = Record<string, unknown>;
export interface LogRecord extends LogFields {
  time: string;
  level: Exclude<LogLevel, 'silent'>;
  msg: string;
}
export type LogSink = (record: LogRecord) => void;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
  /** A logger that adds `fields` (e.g. a request ID) to every record. */
  child(fields: LogFields): Logger;
}

const SEVERITY: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };

export const REDACTED = '[redacted]';

/**
 * Keys whose values are never logged: credentials, contact details, media locations and
 * health values. Matched case-insensitively anywhere in the key.
 */
const SENSITIVE_KEY =
  /pass(word|wd)?|token|secret|authori[sz]ation|cookie|api[-_]?key|credential|uri|url|email|phone|weight|height|kcal|calorie|macro|bodyfat|measurement|photo|image|birth/i;

const SECRET_PATTERNS: [RegExp, string][] = [
  [/mongodb(\+srv)?:\/\/\S+/gi, 'mongodb://[redacted]'],
  [/bearer\s+[\w.~+/=-]+/gi, 'Bearer [redacted]'],
  [/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[redacted-jwt]'],
  // Google API keys (Gemini), should one ever end up in an error message.
  [/AIza[\w-]{30,}/g, '[redacted-api-key]'],
  [/AQ\.[\w-]{20,}/g, '[redacted-api-key]'],
];

export function scrubText(text: string): string {
  return SECRET_PATTERNS.reduce(
    (out, [pattern, replacement]) => out.replace(pattern, replacement),
    text,
  );
}

const MAX_DEPTH = 5;

function sanitize(value: unknown, depth: number, includeStack: boolean): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: scrubText(value.message),
      ...(includeStack && value.stack ? { stack: scrubText(value.stack) } : {}),
    };
  }
  if (typeof value === 'string') return scrubText(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return '[truncated]';
  if (Array.isArray(value)) return value.map((item) => sanitize(item, depth + 1, includeStack));

  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    out[key] = SENSITIVE_KEY.test(key) ? REDACTED : sanitize(inner, depth + 1, includeStack);
  }
  return out;
}

/** Writes JSON lines: warnings and errors to stderr, everything else to stdout. */
export const consoleSink: LogSink = (record) => {
  const line = JSON.stringify(record);
  if (record.level === 'error' || record.level === 'warn') console.error(line);
  else console.log(line);
};

export interface LoggerOptions {
  level: LogLevel;
  sink?: LogSink;
  /** Include error stacks. Off in production, where stacks add noise and can reveal paths. */
  includeStacks?: boolean;
  base?: LogFields;
}

export function createLogger(options: LoggerOptions): Logger {
  const sink = options.sink ?? consoleSink;
  const threshold = SEVERITY[options.level];
  const includeStacks = options.includeStacks ?? false;
  const base = options.base ?? {};

  const write = (level: LogRecord['level'], msg: string, fields?: LogFields) => {
    if (SEVERITY[level] < threshold) return;
    const merged = sanitize({ ...base, ...fields }, 0, includeStacks) as LogFields;
    sink({ ...merged, time: new Date().toISOString(), level, msg: scrubText(msg) });
  };

  return {
    debug: (msg, fields) => write('debug', msg, fields),
    info: (msg, fields) => write('info', msg, fields),
    warn: (msg, fields) => write('warn', msg, fields),
    error: (msg, fields) => write('error', msg, fields),
    child: (fields) => createLogger({ ...options, base: { ...base, ...fields } }),
  };
}

let rootLogger: Logger | undefined;

/** The process-wide logger, configured from the validated environment. */
export function getLogger(): Logger {
  if (!rootLogger) {
    const env = getEnv();
    rootLogger = createLogger({
      level: env.logLevel,
      includeStacks: !env.isProduction,
      base: { service: 'fito-api' },
    });
  }
  return rootLogger;
}

/** Test helper: replace the process-wide logger (pass undefined to rebuild it from env). */
export function setLogger(logger: Logger | undefined): void {
  rootLogger = logger;
}
