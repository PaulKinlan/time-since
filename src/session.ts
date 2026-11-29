/**
 * HMAC-SHA256 signed, HttpOnly cookie sessions + CSRF helpers built purely on
 * Web Crypto (`crypto.subtle` / `crypto.getRandomValues`) for Cloudflare Workers.
 */

export const SESSION_COOKIE_NAME = "ts_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
export const MIN_SECRET_LENGTH = 16;

export interface SessionData {
  email?: string;
  csrfToken: string;
  exp: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Isolate-scoped development fallback key (never request state). Used only
// when SESSION_SECRET is missing, so sessions survive within one isolate in
// local dev. Production deployments must set SESSION_SECRET via
// `wrangler secret put SESSION_SECRET`.
let fallbackKeyPromise: Promise<CryptoKey> | null = null;

function importHmacKey(raw: BufferSource): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    raw,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/** Returns true if the provided secret is long enough to sign sessions. */
export function isStrongSecret(secret: string | undefined): secret is string {
  return typeof secret === "string" && secret.length >= MIN_SECRET_LENGTH;
}

/**
 * Imports the HMAC signing key from SESSION_SECRET, or falls back to an
 * ephemeral random key (development only) when it is missing or too short.
 */
export async function getSigningKey(secret?: string): Promise<CryptoKey> {
  if (isStrongSecret(secret)) {
    return await importHmacKey(encoder.encode(secret));
  }
  if (!fallbackKeyPromise) {
    fallbackKeyPromise = importHmacKey(
      crypto.getRandomValues(new Uint8Array(32)),
    );
  }
  return await fallbackKeyPromise;
}

export function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(
    /=+$/,
    "",
  );
}

export function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) {
    throw new TypeError("Invalid base64url input");
  }
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function encodeHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Generates a random 128-bit hexadecimal CSRF token. */
export function generateCsrfToken(): string {
  return encodeHex(crypto.getRandomValues(new Uint8Array(16)));
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/** Creates a fresh anonymous session with a new CSRF token. */
export function createAnonymousSession(): SessionData {
  return {
    csrfToken: generateCsrfToken(),
    exp: nowSeconds() + SESSION_TTL_SECONDS,
  };
}

/** Creates a fresh authenticated session (rotating the CSRF token). */
export function createUserSession(email: string): SessionData {
  return {
    email,
    csrfToken: generateCsrfToken(),
    exp: nowSeconds() + SESSION_TTL_SECONDS,
  };
}

/** Signs and serializes session data as `<payload>.<hmac>` (base64url). */
export async function signSession(
  session: SessionData,
  key: CryptoKey,
): Promise<string> {
  const payload = encodeBase64Url(encoder.encode(JSON.stringify(session)));
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payload),
  );
  return `${payload}.${encodeBase64Url(new Uint8Array(signature))}`;
}

/**
 * Verifies a signed session token with `crypto.subtle.verify` (constant-time
 * HMAC check) and returns the parsed session, or null if invalid/expired.
 */
export async function verifySession(
  token: string | undefined,
  key: CryptoKey,
): Promise<SessionData | null> {
  if (!token || token.length > 4096) return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf(".")) return null;

  const payload = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payload || !sigB64) return null;

  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      decodeBase64Url(sigB64),
      encoder.encode(payload),
    );
    if (!valid) return null;

    const parsed = JSON.parse(
      decoder.decode(decodeBase64Url(payload)),
    ) as Partial<SessionData>;
    if (
      typeof parsed.csrfToken !== "string" ||
      parsed.csrfToken.length < 16 ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= nowSeconds()
    ) {
      return null;
    }

    return {
      email: typeof parsed.email === "string" && parsed.email.length > 0
        ? parsed.email
        : undefined,
      csrfToken: parsed.csrfToken,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Constant-time CSRF token comparison. Both values are hashed to a fixed size
 * with SHA-256 first (so length is not leaked) and compared with the Workers
 * `crypto.subtle.timingSafeEqual` primitive.
 */
export async function verifyCsrfToken(
  expected: string,
  submitted: unknown,
): Promise<boolean> {
  if (typeof submitted !== "string" || expected.length === 0) return false;
  const [expectedHash, submittedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
    crypto.subtle.digest("SHA-256", encoder.encode(submitted)),
  ]);
  return crypto.subtle.timingSafeEqual(expectedHash, submittedHash);
}
