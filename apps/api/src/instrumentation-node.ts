/**
 * Node.js start-up checks, imported by src/instrumentation.ts only under the Node runtime.
 * Validates the environment so a misconfigured server refuses to start (security requirement S2)
 * instead of failing later on the first request that needs a missing value.
 */
import { EnvValidationError, getEnv, type ServerEnv } from '@/server/config/env';
import { getLogger } from '@/server/log/logger';

let env: ServerEnv;
try {
  env = getEnv();
} catch (error) {
  if (!(error instanceof EnvValidationError)) throw error;
  // Exit instead of serving 500s from a half-started process, so the host's health checks and
  // restarts notice. The message names variables, never their values.
  console.error(`FITO API refused to start. ${error.message}`);
  process.exit(1);
}

const log = getLogger();
log.info('FITO API starting', {
  nodeEnv: env.nodeEnv,
  database: env.mongo ? { name: env.mongo.dbName } : 'not_configured',
  logLevel: env.logLevel,
  // The model id only: the API key is never logged.
  ai: env.ai
    ? { foodScanModel: env.ai.foodScanModel, bodyScanModel: env.ai.bodyScanModel }
    : 'not_configured',
});
if (!env.mongo) {
  log.warn('MONGODB_URI is not set: database-backed endpoints are unavailable', {
    hint: 'Copy apps/api/.env.example to apps/api/.env.local and fill it in.',
  });
}
if (!env.ai) {
  log.warn('GEMINI_API_KEY is not set: the AI food scanner answers AI_UNAVAILABLE', {
    hint: 'Add a paid-tier Gemini API key to apps/api/.env.local (see .env.example).',
  });
}
