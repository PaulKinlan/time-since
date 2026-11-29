import { describe, expect, it } from "vitest";
import {
  createAnonymousSession,
  createUserSession,
  decodeBase64Url,
  encodeBase64Url,
  generateCsrfToken,
  getSigningKey,
  isStrongSecret,
  signSession,
  verifyCsrfToken,
  verifySession,
} from "../src/session";

const SECRET = "unit-test-secret-abcdefghijklmnop";

describe("HMAC-signed session cookies", () => {
  it("round-trips a signed session", async () => {
    const key = await getSigningKey(SECRET);
    const session = {
      email: "alice@example.com",
      csrfToken: "0123456789abcdef0123456789abcdef",
      exp: Math.floor(Date.now() / 1000) + 300,
    };
    const token = await signSession(session, key);
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(await verifySession(token, key)).toEqual(session);
  });

  it("rejects tampered payloads and signatures", async () => {
    const key = await getSigningKey(SECRET);
    const token = await signSession(createUserSession("a@example.com"), key);
    const [payload, sig] = token.split(".");
    expect(await verifySession(`${payload}.tampered`, key)).toBeNull();
    expect(await verifySession(`tampered.${sig}`, key)).toBeNull();

    // Forge a payload claiming a different email with the original signature.
    const forged = encodeBase64Url(
      new TextEncoder().encode(
        JSON.stringify({
          email: "mallory@example.com",
          csrfToken: "0123456789abcdef0123456789abcdef",
          exp: Math.floor(Date.now() / 1000) + 300,
        }),
      ),
    );
    expect(await verifySession(`${forged}.${sig}`, key)).toBeNull();
  });

  it("rejects tokens signed with a different secret", async () => {
    const key = await getSigningKey(SECRET);
    const otherKey = await getSigningKey("another-secret-0123456789abcdef");
    const token = await signSession(createAnonymousSession(), otherKey);
    expect(await verifySession(token, key)).toBeNull();
  });

  it("rejects expired sessions", async () => {
    const key = await getSigningKey(SECRET);
    const expired = await signSession(
      {
        csrfToken: "0123456789abcdef0123456789abcdef",
        exp: Math.floor(Date.now() / 1000) - 10,
      },
      key,
    );
    expect(await verifySession(expired, key)).toBeNull();
  });

  it("rejects malformed tokens and weak CSRF tokens", async () => {
    const key = await getSigningKey(SECRET);
    for (
      const bad of [undefined, "", ".", "abc", "a.b.c", ".sig", "payload.", "!!.??"]
    ) {
      expect(await verifySession(bad, key)).toBeNull();
    }
    const weak = await signSession(
      { csrfToken: "short", exp: Math.floor(Date.now() / 1000) + 60 },
      key,
    );
    expect(await verifySession(weak, key)).toBeNull();
    expect(await verifySession("a".repeat(5000) + ".b", key)).toBeNull();
  });

  it("falls back to a stable ephemeral key when SESSION_SECRET is weak or missing", async () => {
    expect(isStrongSecret(undefined)).toBe(false);
    expect(isStrongSecret("short")).toBe(false);
    expect(isStrongSecret(SECRET)).toBe(true);
    const k1 = await getSigningKey(undefined);
    const k2 = await getSigningKey("short");
    expect(k1).toBe(k2);
    const token = await signSession(createAnonymousSession(), k1);
    expect(await verifySession(token, k2)).not.toBeNull();
    const strong = await getSigningKey(SECRET);
    expect(await verifySession(token, strong)).toBeNull();
  });
});

describe("CSRF tokens", () => {
  it("generates unique 128-bit hex tokens via crypto.getRandomValues", () => {
    const tokens = new Set(Array.from({ length: 50 }, generateCsrfToken));
    expect(tokens.size).toBe(50);
    for (const t of tokens) expect(t).toMatch(/^[0-9a-f]{32}$/);
  });

  it("compares tokens in constant time (hashed, length-independent)", async () => {
    expect(await verifyCsrfToken("secret-token", "secret-token")).toBe(true);
    expect(await verifyCsrfToken("secret-token", "wrong-token!")).toBe(false);
    expect(await verifyCsrfToken("secret-token", "secret-token-longer")).toBe(
      false,
    );
    expect(await verifyCsrfToken("secret-token", "")).toBe(false);
    expect(await verifyCsrfToken("secret-token", null)).toBe(false);
    expect(await verifyCsrfToken("secret-token", undefined)).toBe(false);
    expect(await verifyCsrfToken("", "")).toBe(false);
    expect(
      await verifyCsrfToken("secret-token", new File(["x"], "x.txt")),
    ).toBe(false);
  });

  it("rotates CSRF tokens for new sessions", () => {
    const a = createAnonymousSession();
    const b = createUserSession("a@example.com");
    expect(a.csrfToken).not.toBe(b.csrfToken);
    expect(b.email).toBe("a@example.com");
    expect(a.email).toBeUndefined();
  });
});

describe("base64url", () => {
  it("round-trips arbitrary bytes", () => {
    const bytes = crypto.getRandomValues(new Uint8Array(257));
    const encoded = encodeBase64Url(bytes);
    expect(encoded).not.toMatch(/[+/=]/);
    expect(Array.from(decodeBase64Url(encoded))).toEqual(Array.from(bytes));
  });

  it("rejects invalid characters", () => {
    expect(() => decodeBase64Url("abc+/=")).toThrow();
  });
});
