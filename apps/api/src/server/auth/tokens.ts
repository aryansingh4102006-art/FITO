/**
 * Access and refresh tokens (ARCHITECTURE.md §3.3, security requirement S4).
 *
 * - Access token: a 15-minute JWT signed with Ed25519 (EdDSA via jose). Claims: `sub` (user ID)
 *   and `sid` (session = refresh-token family), so revoking a session also stops its access
 *   tokens on the next request (see auth/authenticate.ts).
 * - Refresh token: 32 random bytes, base64url. Only its SHA-256 is stored.
 */
import { createHash, createPublicKey, randomBytes, type KeyObject } from 'node:crypto';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
export const JWT_ISSUER = 'fito-api';
export const JWT_AUDIENCE = 'fito-app';
/** Tolerated clock difference between servers when checking `exp` and `iat`. */
const CLOCK_TOLERANCE_SECONDS = 5;

export interface AccessTokenClaims {
  userId: string;
  sessionId: string;
}

export interface SignedAccessToken {
  token: string;
  expiresAt: Date;
}

/** Key ID: a short fingerprint of the public key, so keys can be rotated later. */
function keyId(privateKey: KeyObject): string {
  const spki = createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
  return createHash('sha256').update(spki).digest('base64url').slice(0, 16);
}

export async function signAccessToken(
  privateKey: KeyObject,
  claims: AccessTokenClaims,
  now: Date = new Date(),
): Promise<SignedAccessToken> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAtSeconds = issuedAt + ACCESS_TOKEN_TTL_SECONDS;
  const token = await new SignJWT({ sid: claims.sessionId })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT', kid: keyId(privateKey) })
    .setSubject(claims.userId)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAtSeconds)
    .sign(privateKey);
  return { token, expiresAt: new Date(expiresAtSeconds * 1000) };
}

export type AccessTokenFailure = 'expired' | 'invalid';

/** Verifies signature, algorithm, issuer, audience and expiry. Never throws. */
export async function verifyAccessToken(
  privateKey: KeyObject,
  token: string,
): Promise<{ ok: true; claims: AccessTokenClaims } | { ok: false; reason: AccessTokenFailure }> {
  try {
    const { payload } = await jwtVerify(token, createPublicKey(privateKey), {
      algorithms: ['EdDSA'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      clockTolerance: CLOCK_TOLERANCE_SECONDS,
      requiredClaims: ['sub', 'exp', 'iat'],
    });
    if (typeof payload.sub !== 'string' || !/^[a-f0-9]{24}$/.test(payload.sub)) {
      return { ok: false, reason: 'invalid' };
    }
    if (typeof payload.sid !== 'string' || payload.sid.length === 0) {
      return { ok: false, reason: 'invalid' };
    }
    return { ok: true, claims: { userId: payload.sub, sessionId: payload.sid } };
  } catch (error) {
    return { ok: false, reason: error instanceof joseErrors.JWTExpired ? 'expired' : 'invalid' };
  }
}

/** A new opaque refresh token and the hash that is stored for it. */
export function newRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
