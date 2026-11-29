import { deleteCookie, getCookies, setCookie } from "@std/http/cookie";
import { decodeBase64Url, encodeBase64Url } from "@std/encoding/base64url";
import { encodeHex } from "@std/encoding/hex";
import { timingSafeEqual } from "@std/crypto/timing-safe-equal";

export const SESSION_COOKIE_NAME = "ts_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export interface SessionData {
  email?: string;
  csrfToken: string;
  exp: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let fallbackKeyPromise: Promise<CryptoKey> | null = null;

async function getSigningKey(): Promise<CryptoKey> {
  const secret = Deno.env.get("SESSION_SECRET");
  if (secret && secret.length >= 16) {
    return await globalThis.crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
  }
  if (!fallbackKeyPromise) {
    const ephemeral = globalThis.crypto.getRandomValues(new Uint8Array(32));
    fallbackKeyPromise = globalThis.crypto.subtle.importKey(
      "raw",
      ephemeral,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
  }
  return await fallbackKeyPromise;
}

/** Generates a random 128-bit hexadecimal CSRF token. */
export function generateCsrfToken(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return encodeHex(bytes);
}

/** Creates a fresh anonymous session with a new CSRF token. */
export function createAnonymousSession(): SessionData {
  return {
    csrfToken: generateCsrfToken(),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
}

/** Signs and serializes session data as `<payload>.<hmac>`. */
export async function signSession(session: SessionData): Promise<string> {
  const payload = encodeBase64Url(encoder.encode(JSON.stringify(session)));
  const key = await getSigningKey();
  const signature = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payload),
  );
  return `${payload}.${encodeBase64Url(new Uint8Array(signature))}`;
}

/** Verifies and parses a signed session token, returning null if invalid or expired. */
export async function verifySession(
  token: string,
): Promise<SessionData | null> {
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf(".")) {
    return null;
  }

  const payload = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payload || !sigB64) {
    return null;
  }

  try {
    const key = await getSigningKey();
    const sigBytes = decodeBase64Url(sigB64);
    const sigCopy = new Uint8Array(new ArrayBuffer(sigBytes.byteLength));
    sigCopy.set(sigBytes);
    const valid = await globalThis.crypto.subtle.verify(
      "HMAC",
      key,
      sigCopy,
      encoder.encode(payload),
    );
    if (!valid) {
      return null;
    }

    const parsed = JSON.parse(
      decoder.decode(decodeBase64Url(payload)),
    ) as Partial<SessionData>;
    if (
      typeof parsed.csrfToken !== "string" ||
      parsed.csrfToken.length < 16 ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Math.floor(Date.now() / 1000)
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

/** Reads and verifies the session cookie from an incoming request. */
export async function getSessionFromRequest(
  req: Request,
): Promise<SessionData | null> {
  const cookies = getCookies(req.headers);
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw) {
    return null;
  }
  return await verifySession(raw);
}

/** Writes the signed HttpOnly session cookie onto response headers. */
export async function writeSessionCookie(
  headers: Headers,
  req: Request,
  session: SessionData,
): Promise<void> {
  const value = await signSession(session);
  const url = new URL(req.url);
  setCookie(headers, {
    name: SESSION_COOKIE_NAME,
    value,
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: url.protocol === "https:",
  });
}

/** Clears the session cookie from response headers. */
export function clearSessionCookie(headers: Headers): void {
  deleteCookie(headers, SESSION_COOKIE_NAME, { path: "/" });
}

/** Constant-time CSRF token validation. */
export function verifyCsrfToken(
  expected: string,
  submitted: FormDataEntryValue | null,
): boolean {
  if (typeof submitted !== "string" || expected.length === 0) {
    return false;
  }
  const expectedBytes = encoder.encode(expected);
  const submittedBytes = encoder.encode(submitted);
  if (expectedBytes.byteLength !== submittedBytes.byteLength) {
    return false;
  }
  return timingSafeEqual(expectedBytes, submittedBytes);
}
