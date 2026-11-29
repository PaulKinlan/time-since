import { verifyCsrfToken } from "./session";

export type ParsedAuthForm =
  | { ok: true; email: string; password: string }
  | { ok: false; status: 400 | 403; error: string; email?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;
const MAX_PASSWORD_LENGTH = 1024;

/** Parses and validates CSRF + credentials from an auth POST form body. */
export async function parseAuthForm(
  form: FormData,
  expectedCsrfToken: string,
  minPasswordLength: number,
): Promise<ParsedAuthForm> {
  if (!(await verifyCsrfToken(expectedCsrfToken, form.get("csrfToken")))) {
    return {
      ok: false,
      status: 403,
      error: "Invalid or expired form session. Please reload and try again.",
    };
  }

  const rawEmail = form.get("email");
  const rawPassword = form.get("password");
  const email = typeof rawEmail === "string" ? rawEmail.trim() : "";
  const password = typeof rawPassword === "string" ? rawPassword : "";

  if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(email)) {
    return {
      ok: false,
      status: 400,
      error: "Please enter a valid email address.",
      email: email.slice(0, MAX_EMAIL_LENGTH),
    };
  }

  if (password.length < minPasswordLength) {
    return {
      ok: false,
      status: 400,
      error: minPasswordLength > 1
        ? `Password must be at least ${minPasswordLength} characters.`
        : "Password is required.",
      email,
    };
  }

  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      status: 400,
      error: "Password is too long.",
      email,
    };
  }

  return { ok: true, email, password };
}
