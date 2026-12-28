const HASH_PREFIX = 'pbkdf2-sha256';
const HASH_ITERATIONS = 310000;
const SESSION_TTL_SECONDS = 30 * 60;
const COOKIE_NAME = 'breed_security_session';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

async function derivePasswordKey(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    256
  );
  return new Uint8Array(bits);
}

/**
 * Hash format:
 * pbkdf2-sha256$310000$<base64url salt>$<base64url derived key>
 *
 * Generate this value locally with Web Crypto. Never store the plaintext
 * password in source code, frontend assets, or ordinary Worker variables.
 */
export async function verifySecurityPassword(password: string, encodedHash: string): Promise<boolean> {
  const parts = encodedHash.split('$');
  if (parts.length !== 4 || parts[0] !== HASH_PREFIX) return false;

  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 1000000) return false;

  try {
    const salt = base64UrlToBytes(parts[2]);
    const expected = base64UrlToBytes(parts[3]);
    if (salt.length < 16 || expected.length !== 32) return false;
    const actual = await derivePasswordKey(password, salt, iterations);
    return constantTimeEqual(actual, expected);
  } catch {
    return false;
  }
}

async function importSessionKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function createSecuritySession(secret: string, now = Date.now()): Promise<string> {
  const payload = {
    purpose: 'breed-security',
    issuedAt: Math.floor(now / 1000),
    expiresAt: Math.floor(now / 1000) + SESSION_TTL_SECONDS
  };
  const encodedPayload = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importSessionKey(secret);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encodedPayload));
  return encodedPayload + '.' + bytesToBase64Url(new Uint8Array(signature));
}

export async function verifySecuritySession(token: string, secret: string, now = Date.now()): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;

  try {
    const key = await importSessionKey(secret);
    const signature = base64UrlToBytes(parts[1]);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      signature,
      new TextEncoder().encode(parts[0])
    );
    if (!valid) return false;

    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[0]))) as {
      purpose?: string;
      issuedAt?: number;
      expiresAt?: number;
    };
    const current = Math.floor(now / 1000);
    return payload.purpose === 'breed-security' &&
      Number.isInteger(payload.issuedAt) &&
      Number.isInteger(payload.expiresAt) &&
      Number(payload.issuedAt) <= current + 60 &&
      Number(payload.expiresAt) > current &&
      Number(payload.expiresAt) - Number(payload.issuedAt) === SESSION_TTL_SECONDS;
  } catch {
    return false;
  }
}

export function getSecuritySessionCookie(request: Request): string | null {
  const cookieHeader = request.headers.get('cookie') || '';
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === COOKIE_NAME) {
      return part.slice(separator + 1).trim() || null;
    }
  }
  return null;
}

export function securitySessionCookie(value: string, maxAge = SESSION_TTL_SECONDS): string {
  return `${COOKIE_NAME}=${value}; Path=/api/security; HttpOnly; Secure; SameSite=None; Max-Age=${maxAge}`;
}

export function clearSecuritySessionCookie(): string {
  return securitySessionCookie('', 0);
}

export const SECURITY_SESSION_TTL_SECONDS = SESSION_TTL_SECONDS;
