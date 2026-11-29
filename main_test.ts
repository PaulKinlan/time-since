import {
  assert,
  assertEquals,
  assertMatch,
  assertNotEquals,
  assertStringIncludes,
} from "@std/assert";
import { createHandler } from "$fresh/server.ts";
import manifest from "./fresh.gen.ts";
import config from "./fresh.config.ts";
import { parseAuthForm } from "./lib/auth.ts";
import {
  createAnonymousSession,
  SESSION_COOKIE_NAME,
  signSession,
  verifyCsrfToken,
  verifySession,
} from "./lib/session.ts";
import { type AuthClient, setAuthClientForTesting } from "./lib/supabase.ts";

function extractCookiePair(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  assert(setCookie, "Expected Set-Cookie header");
  return setCookie.split(";")[0];
}

function extractCsrfToken(html: string): string {
  const match = html.match(/name="csrfToken"\s+value="([^"]+)"/);
  assert(match && match[1], "Expected hidden csrfToken input in HTML");
  return match[1];
}

Deno.test("signed session cookies round-trip and reject tampering or expiry", async () => {
  const session = {
    email: "alice@example.com",
    csrfToken: "0123456789abcdef0123456789abcdef",
    exp: Math.floor(Date.now() / 1000) + 300,
  };
  const token = await signSession(session);
  const verified = await verifySession(token);
  assertEquals(verified, session);

  const [payload, sig] = token.split(".");
  assertEquals(await verifySession(`${payload}.tampered`), null);
  assertEquals(await verifySession(`tampered.${sig}`), null);

  const expired = await signSession({
    ...session,
    exp: Math.floor(Date.now() / 1000) - 10,
  });
  assertEquals(await verifySession(expired), null);

  assertEquals(verifyCsrfToken("secret-token", "secret-token"), true);
  assertEquals(verifyCsrfToken("secret-token", "wrong-token!"), false);
  assertEquals(verifyCsrfToken("secret-token", null), false);
});

Deno.test("parseAuthForm validates CSRF, email, and password length", async () => {
  const anon = createAnonymousSession();

  const badCsrfForm = new FormData();
  badCsrfForm.set("csrfToken", "wrong");
  badCsrfForm.set("email", "alice@example.com");
  badCsrfForm.set("password", "secret123");
  const csrfRes = await parseAuthForm(
    new Request("http://localhost/sign-in", {
      method: "POST",
      body: badCsrfForm,
    }),
    anon.csrfToken,
    1,
  );
  assertEquals(csrfRes.ok, false);
  if (!csrfRes.ok) assertEquals(csrfRes.status, 403);

  const badEmailForm = new FormData();
  badEmailForm.set("csrfToken", anon.csrfToken);
  badEmailForm.set("email", "not-an-email");
  badEmailForm.set("password", "secret123");
  const emailRes = await parseAuthForm(
    new Request("http://localhost/sign-in", {
      method: "POST",
      body: badEmailForm,
    }),
    anon.csrfToken,
    1,
  );
  assertEquals(emailRes.ok, false);
  if (!emailRes.ok) assertEquals(emailRes.status, 400);

  const shortPwForm = new FormData();
  shortPwForm.set("csrfToken", anon.csrfToken);
  shortPwForm.set("email", "alice@example.com");
  shortPwForm.set("password", "123");
  const pwRes = await parseAuthForm(
    new Request("http://localhost/sign-up", {
      method: "POST",
      body: shortPwForm,
    }),
    anon.csrfToken,
    6,
  );
  assertEquals(pwRes.ok, false);
  if (!pwRes.ok) assertEquals(pwRes.status, 400);
});

Deno.test("HTTP routes render cleanly when Supabase is unconfigured", async () => {
  setAuthClientForTesting(null);
  try {
    const handler = await createHandler(manifest, config);

    const homeRes = await handler(new Request("http://localhost/"));
    assertEquals(homeRes.status, 200);
    const setCookie = homeRes.headers.get("set-cookie") ?? "";
    assertStringIncludes(setCookie, `${SESSION_COOKIE_NAME}=`);
    assertStringIncludes(setCookie, "HttpOnly");
    assertStringIncludes(setCookie, "SameSite=Lax");
    const homeHtml = await homeRes.text();
    assertStringIncludes(homeHtml, '<html lang="en">');
    assertStringIncludes(homeHtml, "Hello, stranger!");
    assert(!homeHtml.includes('<p class="my-4 text-lg text-gray-800"><p>'));

    const signInRes = await handler(new Request("http://localhost/sign-in"));
    assertEquals(signInRes.status, 200);
    const cookie = extractCookiePair(signInRes);
    const signInHtml = await signInRes.text();
    const csrf = extractCsrfToken(signInHtml);
    assertStringIncludes(signInHtml, "Authentication is not configured");

    const form = new FormData();
    form.set("csrfToken", csrf);
    form.set("email", "alice@example.com");
    form.set("password", "password123");
    const postRes = await handler(
      new Request("http://localhost/sign-in", {
        method: "POST",
        headers: { cookie },
        body: form,
      }),
    );
    assertEquals(postRes.status, 503);
    const postHtml = await postRes.text();
    assertStringIncludes(
      postHtml,
      "Authentication service is not configured.",
    );

    const logoRes = await handler(new Request("http://localhost/logo.svg"));
    assertEquals(logoRes.status, 200);
    assertMatch(logoRes.headers.get("content-type") ?? "", /^image\/svg\+xml/);
    await logoRes.body?.cancel();

    const notFound = await handler(new Request("http://localhost/missing"));
    assertEquals(notFound.status, 404);
    await notFound.body?.cancel();
  } finally {
    setAuthClientForTesting(undefined);
  }
});

Deno.test("sign-in, session isolation, sign-up, and POST-only sign-out work end-to-end", async () => {
  const mockClient: AuthClient = {
    auth: {
      signInWithPassword({ email, password }) {
        if (email === "alice@example.com" && password === "correct-horse") {
          return Promise.resolve({
            data: {
              user: { email },
              session: { access_token: "tok" },
            },
            error: null,
          });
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
        return Promise.resolve({
          data: { user: { email }, session: null },
          error: null,
        });
      },
    },
  };

  setAuthClientForTesting(mockClient);
  try {
    const handler = await createHandler(manifest, config);

    // 1. Alice visits sign-in page and gets anonymous cookie + CSRF token.
    const getSignIn = await handler(new Request("http://localhost/sign-in"));
    assertEquals(getSignIn.status, 200);
    const aliceCookie = extractCookiePair(getSignIn);
    const aliceCsrf = extractCsrfToken(await getSignIn.text());

    // 2. Bad password returns 401 with alert message (no silent redirect).
    const badForm = new FormData();
    badForm.set("csrfToken", aliceCsrf);
    badForm.set("email", "alice@example.com");
    badForm.set("password", "wrong-password");
    const badSignIn = await handler(
      new Request("http://localhost/sign-in", {
        method: "POST",
        headers: { cookie: aliceCookie },
        body: badForm,
      }),
    );
    assertEquals(badSignIn.status, 401);
    assertStringIncludes(await badSignIn.text(), "Invalid login credentials");

    // 3. Valid sign-in redirects 303 to / and rotates session cookie.
    const goodForm = new FormData();
    goodForm.set("csrfToken", aliceCsrf);
    goodForm.set("email", "alice@example.com");
    goodForm.set("password", "correct-horse");
    const goodSignIn = await handler(
      new Request("http://localhost/sign-in", {
        method: "POST",
        headers: { cookie: aliceCookie },
        body: goodForm,
      }),
    );
    assertEquals(goodSignIn.status, 303);
    assertEquals(goodSignIn.headers.get("location"), "/");
    const authedCookie = extractCookiePair(goodSignIn);
    assertNotEquals(authedCookie, aliceCookie);
    await goodSignIn.body?.cancel();

    // 4. Alice sees her own email on /; Bob (separate user) still sees stranger!
    const aliceHome = await handler(
      new Request("http://localhost/", { headers: { cookie: authedCookie } }),
    );
    assertEquals(aliceHome.status, 200);
    const aliceHomeHtml = await aliceHome.text();
    assertStringIncludes(aliceHomeHtml, "alice@example.com");
    const authedCsrf = extractCsrfToken(aliceHomeHtml);

    const bobHome = await handler(new Request("http://localhost/"));
    assertEquals(bobHome.status, 200);
    const bobHomeHtml = await bobHome.text();
    assertStringIncludes(bobHomeHtml, "Hello, stranger!");
    assert(!bobHomeHtml.includes("alice@example.com"));

    // 5. GET /sign-out does not clear Alice's session.
    const getSignOut = await handler(
      new Request("http://localhost/sign-out", {
        headers: { cookie: authedCookie },
      }),
    );
    assertEquals(getSignOut.status, 200);
    assertStringIncludes(await getSignOut.text(), "Confirm Sign Out");

    // 6. POST /sign-out with CSRF clears session.
    const signOutForm = new FormData();
    signOutForm.set("csrfToken", authedCsrf);
    const postSignOut = await handler(
      new Request("http://localhost/sign-out", {
        method: "POST",
        headers: { cookie: authedCookie },
        body: signOutForm,
      }),
    );
    assertEquals(postSignOut.status, 303);
    const clearedCookie = extractCookiePair(postSignOut);
    await postSignOut.body?.cancel();

    const afterSignOut = await handler(
      new Request("http://localhost/", { headers: { cookie: clearedCookie } }),
    );
    assertStringIncludes(await afterSignOut.text(), "Hello, stranger!");

    // 7. Sign-up without immediate session shows confirmation notice, not signed in.
    const getSignUp = await handler(new Request("http://localhost/sign-up"));
    const signUpCookie = extractCookiePair(getSignUp);
    const signUpCsrf = extractCsrfToken(await getSignUp.text());

    const pendingForm = new FormData();
    pendingForm.set("csrfToken", signUpCsrf);
    pendingForm.set("email", "pending@example.com");
    pendingForm.set("password", "secret123");
    const pendingRes = await handler(
      new Request("http://localhost/sign-up", {
        method: "POST",
        headers: { cookie: signUpCookie },
        body: pendingForm,
      }),
    );
    assertEquals(pendingRes.status, 200);
    assertStringIncludes(
      await pendingRes.text(),
      "Please check your email to confirm",
    );
  } finally {
    setAuthClientForTesting(undefined);
  }
});
