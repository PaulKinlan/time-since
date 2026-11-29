import { type SessionData, verifyCsrfToken } from "./session.ts";

export type Signed = "In" | "Out";

export type UserSession = {
  signed: Signed;
  email?: string;
};

/** Derives per-request user session view from verified cookie session state. */
export function getUserSession(session?: SessionData): UserSession {
  if (session?.email) {
    return { signed: "In", email: session.email };
  }
  return { signed: "Out" };
}

export type ParsedAuthForm =
  | { ok: true; email: string; password: string }
  | { ok: false; status: number; error: string; email?: string };

/** Parses and validates CSRF + credentials from an auth POST request. */
export async function parseAuthForm(
  req: Request,
  expectedCsrfToken: string,
  minPasswordLength: number,
): Promise<ParsedAuthForm> {
  const form = await req.formData();
  if (!verifyCsrfToken(expectedCsrfToken, form.get("csrfToken"))) {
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

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      ok: false,
      status: 400,
      error: "Please enter a valid email address.",
      email,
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

  return { ok: true, email, password };
}
