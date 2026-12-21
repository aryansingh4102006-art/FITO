/**
 * Generates fresh auth secrets for apps/api/.env.local (or a host's secret store):
 *
 *   npm run auth:keys --workspace @fito/api
 *
 * Prints them to the terminal only: nothing is written to disk. Use different values per
 * environment. Changing JWT_PRIVATE_KEY signs everyone out within 15 minutes (access tokens
 * stop verifying); changing AUTH_CODE_SECRET invalidates codes that were already sent.
 */
import { generateKeyPairSync, randomBytes } from 'node:crypto';

const { privateKey } = generateKeyPairSync('ed25519');
const jwtKey = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const codeSecret = randomBytes(32).toString('base64');

console.log('# FITO auth secrets. Keep them out of git and out of the mobile app.');
console.log(`JWT_PRIVATE_KEY=${jwtKey}`);
console.log(`AUTH_CODE_SECRET=${codeSecret}`);
