/**
 * Generates a fresh key for encrypting private progress photos at rest:
 *
 *   npm run media:key --workspace @fito/api
 *
 * Prints it to the terminal only: nothing is written to disk. Put it in apps/api/.env.local (or
 * the host's secret store) as MEDIA_ENCRYPTION_KEY and keep it safe: photos stored with a key can
 * only be read with that same key, so replacing it makes earlier photos unreadable.
 */
import { randomBytes } from 'node:crypto';

console.log('# FITO photo encryption key. Keep it out of git and out of the mobile app.');
console.log(`MEDIA_ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`);
