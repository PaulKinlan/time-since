import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp, staticAuthProvider } from "../src/app";
import type { AuthClient } from "../src/supabase";
import {
  createUserSession,
  getSigningKey,
  SESSION_COOKIE_NAME,
  signSession,
} from "../src/session";

const BASE = "http://localhost";

function cookiePair(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  expect(setCookie, "expected Set-Cookie header").toBeTruthy();
  return setCookie!.split(";")[0];
}

function csrfFrom(html: string): string {
  const match = html.match(/name="csrfToken" value="([^"]+)"/);
  expect(match?.[1], "expected hidden csrfToken input").toBeTruthy();
  return match![1];
}

function formBody(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const mockClient: AuthClient = {
  auth: {
    signInWithPassword({ email, password }) {
      if (email === "alice@example.com" && password === "correct-horse") {
        return Promise.resolve({
          data: { user: { email }, session: { access_token: "tok" } },
          error: null,
        });
      }
      if (email === "boom@example.com") {
        return Promise.reject(new Error("network down"));
      }
      return Promise.resolve({
        data: { user: null, session: null },
        error: { message: "Invalid login credentials" },
      });
    },
    signUp({ email }) {
      if (email === "confirmed@example.com") {
        return Promise.resolve({
          data: { user: { email }, session: { access_token: "tok2" } },
          error: null,
        });
      }
      if (email === "taken@example.com") {
        return Promise.resolve({
          data: { user: null, session: null },
          error: { message: "User already registered" },
        });
      }
      return Promise.resolve({
        data: { user: { email }, session: null },
        error: null,
      });
    },
  },
};

describe("routes without Supabase configured", () => {
  const app = createApp({ auth: staticAuthProvider(null) });
  const request = (path: string, init?: RequestInit) =>
    app.request(`${BASE}${path}`, init, env);

  it("renders / with a signed HttpOnly SameSite=Lax session cookie", async () => {
    const res = await request("/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/html/);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).not.toContain("Secure");
    const html = await res.text();
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain("Hello, stranger!");
    expect(html).toContain("are not configured in this environment");
    expect(html).toContain('href="/assets/app.css"');
  });

  it("marks cookies Secure on https", async () => {
    const res = await app.request("https://time-since.example/", {}, env);
    expect(res.headers.get("set-cookie")).toContain("Secure");
  });

  it("sends security and no-store cache headers", async () => {
    const res = await request("/");
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("does not re-issue a cookie when a valid session is presented", async () => {
    const first = await request("/");
    const cookie = cookiePair(first);
    const second = await request("/", { headers: { cookie } });
    expect(second.status).toBe(200);
    expect(second.headers.get("set-cookie")).toBeNull();
  });

  it("returns 503 for sign-in POST when auth is unconfigured", async () => {
    const get = await request("/sign-in");
    expect(get.status).toBe(200);
    const cookie = cookiePair(get);
    const html = await get.text();
    expect(html).toContain("Authentication is not configured");
    const post = await request("/sign-in", {
      method: "POST",
      headers: { cookie },
      body: formBody({
        csrfToken: csrfFrom(html),
        email: "alice@example.com",
        password: "password123",
      }),
    });
    expect(post.status).toBe(503);
    expect(await post.text()).toContain(
      "Authentication service is not configured.",
    );
  });

  it("returns a 404 page for unknown routes", async () => {
    const res = await request("/missing");
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("Page not found");
  });

  it("exposes a health endpoint without leaking secrets", async () => {
    const res = await request("/healthz");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      authConfigured: false,
      sessionSecretConfigured: true,
    });
    expect(JSON.stringify(body)).not.toContain(env.SESSION_SECRET);
  });
});

describe("CSRF protection", () => {
  const app = createApp({ auth: staticAuthProvider(mockClient) });
  const request = (path: string, init?: RequestInit) =>
    app.request(`${BASE}${path}`, init, env);

  it("rejects sign-in with a missing or wrong CSRF token (403)", async () => {
    const get = await request("/sign-in");
    const cookie = cookiePair(get);
    await get.text();
    for (const csrfToken of [undefined, "wrong-token"]) {
      const fields: Record<string, string> = {
        email: "alice@example.com",
        password: "correct-horse",
      };
      if (csrfToken) fields.csrfToken = csrfToken;
      const res = await request("/sign-in", {
        method: "POST",
        headers: { cookie },
        body: formBody(fields),
      });
      expect(res.status).toBe(403);
      expect(await res.text()).toContain("Invalid or expired form session");
    }
  });

  it("rejects a CSRF token from a different session", async () => {
    const a = await request("/sign-in");
    const aCsrf = csrfFrom(await a.text());
    const b = await request("/sign-in");
    const bCookie = cookiePair(b);
    await b.text();
    const res = await request("/sign-in", {
      method: "POST",
      headers: { cookie: bCookie },
      body: formBody({
        csrfToken: aCsrf,
        email: "alice@example.com",
        password: "correct-horse",
      }),
    });
    expect(res.status).toBe(403);
  });

  it("rejects cross-origin form posts", async () => {
    const get = await request("/sign-in");
    const cookie = cookiePair(get);
    const csrf = csrfFrom(await get.text());
    const res = await request("/sign-in", {
      method: "POST",
      headers: { cookie, origin: "https://evil.example" },
      body: formBody({
        csrfToken: csrf,
        email: "alice@example.com",
        password: "correct-horse",
      }),
    });
    expect(res.status).toBe(403);
  });

  it("allows same-origin form posts", async () => {
    const get = await request("/sign-in");
    const cookie = cookiePair(get);
    const csrf = csrfFrom(await get.text());
    const res = await request("/sign-in", {
      method: "POST",
      headers: { cookie, origin: BASE },
      body: formBody({
        csrfToken: csrf,
        email: "alice@example.com",
        password: "correct-horse",
      }),
    });
    expect(res.status).toBe(303);
  });

  it("rejects sign-out without a valid CSRF token", async () => {
    const key = await getSigningKey(env.SESSION_SECRET);
    const token = await signSession(createUserSession("alice@example.com"), key);
    const cookie = `${SESSION_COOKIE_NAME}=${token}`;
    const res = await request("/sign-out", {
      method: "POST",
      headers: { cookie },
      body: formBody({ csrfToken: "nope" }),
    });
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
    const home = await request("/", { headers: { cookie } });
    expect(await home.text()).toContain("alice@example.com");
  });

  it("rejects oversized form bodies (413)", async () => {
    const res = await request("/sign-in", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `email=${"a".repeat(20_000)}`,
    });
    expect(res.status).toBe(413);
  });

  it("ignores session cookies signed with another key", async () => {
    const otherKey = await getSigningKey("attacker-controlled-secret-xyz123");
    const forged = await signSession(
      createUserSession("mallory@example.com"),
      otherKey,
    );
    const res = await request("/", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${forged}` },
    });
    const html = await res.text();
    expect(html).toContain("Hello, stranger!");
    expect(html).not.toContain("mallory@example.com");
    expect(res.headers.get("set-cookie")).toContain(`${SESSION_COOKIE_NAME}=`);
  });
});

describe("end-to-end auth flow with a mocked Supabase client", () => {
  const app = createApp({ auth: staticAuthProvider(mockClient) });
  const request = (path: string, init?: RequestInit) =>
    app.request(`${BASE}${path}`, init, env);

  it("signs in, isolates sessions, and signs out via POST only", async () => {
    // 1. Anonymous cookie + CSRF token.
    const getSignIn = await request("/sign-in");
    expect(getSignIn.status).toBe(200);
    const aliceCookie = cookiePair(getSignIn);
    const aliceCsrf = csrfFrom(await getSignIn.text());

    // 2. Bad password -> 401 with alert, email preserved.
    const bad = await request("/sign-in", {
      method: "POST",
      headers: { cookie: aliceCookie },
      body: formBody({
        csrfToken: aliceCsrf,
        email: "alice@example.com",
        password: "wrong-password",
      }),
    });
    expect(bad.status).toBe(401);
    const badHtml = await bad.text();
    expect(badHtml).toContain("Invalid login credentials");
    expect(badHtml).toContain('role="alert"');
    expect(badHtml).toContain('value="alice@example.com"');

    // 3. Valid sign-in -> 303 to / with rotated cookie.
    const good = await request("/sign-in", {
      method: "POST",
      headers: { cookie: aliceCookie },
      body: formBody({
        csrfToken: aliceCsrf,
        email: "alice@example.com",
        password: "correct-horse",
      }),
    });
    expect(good.status).toBe(303);
    expect(good.headers.get("location")).toBe("/");
    const authedCookie = cookiePair(good);
    expect(authedCookie).not.toBe(aliceCookie);

    // 4. Alice sees her email; a separate visitor does not.
    const aliceHome = await request("/", { headers: { cookie: authedCookie } });
    const aliceHtml = await aliceHome.text();
    expect(aliceHtml).toContain("alice@example.com");
    const authedCsrf = csrfFrom(aliceHtml);
    expect(authedCsrf).not.toBe(aliceCsrf);

    const bobHome = await request("/");
    const bobHtml = await bobHome.text();
    expect(bobHtml).toContain("Hello, stranger!");
    expect(bobHtml).not.toContain("alice@example.com");

    // 5. Old (pre-sign-in) CSRF token no longer works after rotation.
    const stale = await request("/sign-out", {
      method: "POST",
      headers: { cookie: authedCookie },
      body: formBody({ csrfToken: aliceCsrf }),
    });
    expect(stale.status).toBe(403);
    await stale.text();

    // 6. GET /sign-out shows a confirmation page and does not clear session.
    const getSignOut = await request("/sign-out", {
      headers: { cookie: authedCookie },
    });
    expect(getSignOut.status).toBe(200);
    expect(getSignOut.headers.get("set-cookie")).toBeNull();
    expect(await getSignOut.text()).toContain("Confirm Sign Out");

    // 7. POST /sign-out with CSRF clears the session.
    const postSignOut = await request("/sign-out", {
      method: "POST",
      headers: { cookie: authedCookie },
      body: formBody({ csrfToken: authedCsrf }),
    });
    expect(postSignOut.status).toBe(303);
    const cleared = cookiePair(postSignOut);
    const after = await request("/", { headers: { cookie: cleared } });
    expect(await after.text()).toContain("Hello, stranger!");
  });

  it("redirects GET /sign-out to / for anonymous visitors", async () => {
    const res = await request("/sign-out");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/");
  });

  it("handles sign-up confirmation, immediate sessions, and errors", async () => {
    const get = await request("/sign-up");
    expect(get.status).toBe(200);
    const cookie = cookiePair(get);
    const html = await get.text();
    expect(html).toContain("Create Account");
    expect(html).toContain('autocomplete="new-password"');
    const csrf = csrfFrom(html);

    const pending = await request("/sign-up", {
      method: "POST",
      headers: { cookie },
      body: formBody({
        csrfToken: csrf,
        email: "pending@example.com",
        password: "secret123",
      }),
    });
    expect(pending.status).toBe(200);
    expect(pending.headers.get("set-cookie")).toBeNull();
    expect(await pending.text()).toContain("Please check your email to confirm");

    const short = await request("/sign-up", {
      method: "POST",
      headers: { cookie },
      body: formBody({
        csrfToken: csrf,
        email: "pending@example.com",
        password: "123",
      }),
    });
    expect(short.status).toBe(400);
    expect(await short.text()).toContain("at least 6 characters");

    const taken = await request("/sign-up", {
      method: "POST",
      headers: { cookie },
      body: formBody({
        csrfToken: csrf,
        email: "taken@example.com",
        password: "secret123",
      }),
    });
    expect(taken.status).toBe(400);
    expect(await taken.text()).toContain("User already registered");

    const confirmed = await request("/sign-up", {
      method: "POST",
      headers: { cookie },
      body: formBody({
        csrfToken: csrf,
        email: "confirmed@example.com",
        password: "secret123",
      }),
    });
    expect(confirmed.status).toBe(303);
    const authed = cookiePair(confirmed);
    const home = await request("/", { headers: { cookie: authed } });
    expect(await home.text()).toContain("confirmed@example.com");
  });

  it("returns 502 when the auth provider throws", async () => {
    const get = await request("/sign-in");
    const cookie = cookiePair(get);
    const csrf = csrfFrom(await get.text());
    const res = await request("/sign-in", {
      method: "POST",
      headers: { cookie },
      body: formBody({
        csrfToken: csrf,
        email: "boom@example.com",
        password: "whatever",
      }),
    });
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("Authentication service is unavailable");
  });

  it("escapes user-controlled values in HTML", async () => {
    const get = await request("/sign-in");
    const cookie = cookiePair(get);
    const csrf = csrfFrom(await get.text());
    const res = await request("/sign-in", {
      method: "POST",
      headers: { cookie },
      body: formBody({
        csrfToken: csrf,
        email: '"><script>alert(1)</script>',
        password: "x",
      }),
    });
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("request body limits", () => {
  const app = createApp({ auth: staticAuthProvider(mockClient) });

  it("rejects streamed bodies over the limit without a content-length", async () => {
    const big = new TextEncoder().encode(`email=${"a".repeat(20_000)}`);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < big.length; i += 4096) {
          controller.enqueue(big.slice(i, i + 4096));
        }
        controller.close();
      },
    });
    const res = await app.request(
      `${BASE}/sign-up`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: stream,
      },
      env,
    );
    expect(res.status).toBe(413);
  });

  it("rejects a declared content-length over the limit", async () => {
    const res = await app.request(
      `${BASE}/sign-out`,
      {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "content-length": "999999",
        },
        body: "csrfToken=x",
      },
      env,
    );
    expect(res.status).toBe(413);
  });

  it("treats non-form bodies as invalid submissions (400)", async () => {
    const get = await app.request(`${BASE}/sign-in`, {}, env);
    const cookie = cookiePair(get);
    await get.text();
    const res = await app.request(
      `${BASE}/sign-in`,
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ email: "a@example.com" }),
      },
      env,
    );
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("Invalid form submission.");
  });
});
