import { describe, expect, it } from "vitest";
import { parseAuthForm } from "../src/auth";
import { createAnonymousSession } from "../src/session";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe("parseAuthForm", () => {
  const anon = createAnonymousSession();

  it("rejects a bad CSRF token with 403", async () => {
    const res = await parseAuthForm(
      form({
        csrfToken: "wrong",
        email: "alice@example.com",
        password: "secret123",
      }),
      anon.csrfToken,
      1,
    );
    expect(res).toMatchObject({ ok: false, status: 403 });
  });

  it("rejects a missing CSRF token with 403", async () => {
    const res = await parseAuthForm(
      form({ email: "alice@example.com", password: "secret123" }),
      anon.csrfToken,
      1,
    );
    expect(res).toMatchObject({ ok: false, status: 403 });
  });

  it("rejects an invalid email with 400", async () => {
    const res = await parseAuthForm(
      form({
        csrfToken: anon.csrfToken,
        email: "not-an-email",
        password: "secret123",
      }),
      anon.csrfToken,
      1,
    );
    expect(res).toMatchObject({ ok: false, status: 400 });
  });

  it("enforces minimum password length", async () => {
    const res = await parseAuthForm(
      form({
        csrfToken: anon.csrfToken,
        email: "alice@example.com",
        password: "123",
      }),
      anon.csrfToken,
      6,
    );
    expect(res).toMatchObject({
      ok: false,
      status: 400,
      error: "Password must be at least 6 characters.",
    });
    const empty = await parseAuthForm(
      form({ csrfToken: anon.csrfToken, email: "alice@example.com" }),
      anon.csrfToken,
      1,
    );
    expect(empty).toMatchObject({ ok: false, error: "Password is required." });
  });

  it("rejects overly long input", async () => {
    const longPw = await parseAuthForm(
      form({
        csrfToken: anon.csrfToken,
        email: "alice@example.com",
        password: "x".repeat(2000),
      }),
      anon.csrfToken,
      1,
    );
    expect(longPw).toMatchObject({ ok: false, status: 400 });
    const longEmail = await parseAuthForm(
      form({
        csrfToken: anon.csrfToken,
        email: `${"a".repeat(300)}@example.com`,
        password: "secret123",
      }),
      anon.csrfToken,
      1,
    );
    expect(longEmail).toMatchObject({ ok: false, status: 400 });
  });

  it("accepts valid credentials and trims the email", async () => {
    const res = await parseAuthForm(
      form({
        csrfToken: anon.csrfToken,
        email: "  alice@example.com ",
        password: "secret123",
      }),
      anon.csrfToken,
      6,
    );
    expect(res).toEqual({
      ok: true,
      email: "alice@example.com",
      password: "secret123",
    });
  });
});
