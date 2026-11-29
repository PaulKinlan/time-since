import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { parseAuthForm } from "./auth";
import {
  createAnonymousSession,
  createUserSession,
  getSigningKey,
  isStrongSecret,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  type SessionData,
  signSession,
  verifyCsrfToken,
  verifySession,
} from "./session";
import {
  type AuthClient,
  type AuthClientFactory,
  getSupabaseCredentials,
  supabaseAuthClientFactory,
} from "./supabase";
import { type AuthPageProps, pages } from "./views";

export interface AuthProvider {
  /** Whether authentication is available (cheap check used on GET pages). */
  isConfigured(env: Env): boolean;
  /** Creates an auth client for this request, or null when unconfigured. */
  getClient(env: Env): AuthClient | null;
}

export const supabaseAuthProvider: AuthProvider = {
  isConfigured: (env) => getSupabaseCredentials(env) !== null,
  getClient: (env) => supabaseAuthClientFactory(env),
};

/** Builds an AuthProvider from a fixed client (or null), used by tests. */
export function staticAuthProvider(client: AuthClient | null): AuthProvider {
  return { isConfigured: () => client !== null, getClient: () => client };
}

export type { AuthClientFactory };

type AppEnv = {
  Bindings: Env;
  Variables: {
    session: SessionData;
    sessionDirty: boolean;
  };
};

type AppContext = Context<AppEnv>;

const MAX_FORM_BYTES = 16 * 1024;

const CONTENT_SECURITY_POLICY = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'"],
  imgSrc: ["'self'", "data:"],
  connectSrc: ["'self'"],
  fontSrc: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
  baseUri: ["'none'"],
  objectSrc: ["'none'"],
};

function log(
  level: "info" | "warn" | "error",
  message: string,
  fields: Record<string, unknown> = {},
): void {
  const line = JSON.stringify({ level, message, ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

async function render(
  c: AppContext,
  node: unknown,
  status: ContentfulStatusCode = 200,
): Promise<Response> {
  const html = await Promise.resolve(node);
  return c.html(`<!DOCTYPE html>${html}`, status);
}

function redirectHome(c: AppContext): Response {
  return c.redirect("/", 303);
}

/** Replaces the session with a fresh one and marks the cookie for rewrite. */
function replaceSession(c: AppContext, session: SessionData): void {
  c.set("session", session);
  c.set("sessionDirty", true);
}

class PayloadTooLargeError extends Error {
  constructor() {
    super("Payload too large");
    this.name = "PayloadTooLargeError";
  }
}

/** Reads the request body with a hard byte cap (streamed, never unbounded). */
async function readBodyLimited(
  req: Request,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw new PayloadTooLargeError();
  if (!req.body) return new Uint8Array(new ArrayBuffer(0));
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new PayloadTooLargeError();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(new ArrayBuffer(size));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Parses a size-capped form body; null if it is not valid form data. */
async function readForm(c: AppContext): Promise<FormData | null> {
  const body = await readBodyLimited(c.req.raw, MAX_FORM_BYTES);
  try {
    return await new Response(body, {
      headers: { "content-type": c.req.header("content-type") ?? "" },
    }).formData();
  } catch {
    return null;
  }
}

export interface AppOptions {
  auth?: AuthProvider;
}

/** Creates the Hono application (injectable auth provider for tests). */
export function createApp(options: AppOptions = {}): Hono<AppEnv> {
  const auth = options.auth ?? supabaseAuthProvider;
  const app = new Hono<AppEnv>();

  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: CONTENT_SECURITY_POLICY,
      referrerPolicy: "strict-origin-when-cross-origin",
      xFrameOptions: "DENY",
      crossOriginEmbedderPolicy: false,
    }),
  );

  // Cross-origin form posts are rejected (defence in depth on top of the
  // per-session synchronizer CSRF token and SameSite=Lax cookie).
  app.use("*", async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "HEAD") {
      const origin = c.req.header("origin");
      if (origin && origin !== new URL(c.req.url).origin) {
        log("warn", "cross-origin request rejected", {
          path: c.req.path,
          origin,
        });
        return c.text("Forbidden: cross-origin request", 403);
      }
    }
    await next();
  });

  // HMAC-signed HttpOnly session cookie middleware.
  app.use("*", async (c, next) => {
    const key = await getSigningKey(c.env.SESSION_SECRET);
    const existing = await verifySession(
      getCookie(c, SESSION_COOKIE_NAME),
      key,
    );
    c.set("session", existing ?? createAnonymousSession());
    c.set("sessionDirty", existing === null);

    await next();

    c.header("Cache-Control", "private, no-store");
    if (c.get("sessionDirty")) {
      setCookie(
        c,
        SESSION_COOKIE_NAME,
        await signSession(c.get("session"), key),
        {
          httpOnly: true,
          sameSite: "Lax",
          path: "/",
          maxAge: SESSION_TTL_SECONDS,
          secure: new URL(c.req.url).protocol === "https:",
        },
      );
    }
  });

  app.get("/", (c) => {
    const session = c.get("session");
    return render(
      c,
      pages.home({
        email: session.email,
        csrfToken: session.csrfToken,
        configured: auth.isConfigured(c.env),
      }),
    );
  });

  const authPage = (
    c: AppContext,
    mode: "In" | "Up",
    extra: Partial<AuthPageProps> = {},
    status: ContentfulStatusCode = 200,
  ) => {
    const session = c.get("session");
    return render(
      c,
      pages.auth({
        mode,
        csrfToken: session.csrfToken,
        configured: auth.isConfigured(c.env),
        userEmail: session.email,
        ...extra,
      }),
      status,
    );
  };

  const handleAuthPost = async (c: AppContext, mode: "In" | "Up") => {
    const form = await readForm(c);
    if (!form) {
      return authPage(c, mode, { error: "Invalid form submission." }, 400);
    }
    const parsed = await parseAuthForm(
      form,
      c.get("session").csrfToken,
      mode === "In" ? 1 : 6,
    );
    if (!parsed.ok) {
      return authPage(
        c,
        mode,
        { error: parsed.error, email: parsed.email },
        parsed.status,
      );
    }

    const client = auth.getClient(c.env);
    if (!client) {
      return authPage(c, mode, {
        configured: false,
        error: "Authentication service is not configured.",
        email: parsed.email,
      }, 503);
    }

    try {
      if (mode === "In") {
        const { data: { user }, error } = await client.auth.signInWithPassword(
          { email: parsed.email, password: parsed.password },
        );
        if (error != null || !user?.email) {
          return authPage(c, mode, {
            configured: true,
            error: error?.message ?? "Invalid email or password.",
            email: parsed.email,
          }, 401);
        }
        replaceSession(c, createUserSession(user.email));
        return redirectHome(c);
      }

      const { data: { user, session }, error } = await client.auth.signUp({
        email: parsed.email,
        password: parsed.password,
      });
      if (error != null) {
        return authPage(c, mode, {
          configured: true,
          error: error.message,
          email: parsed.email,
        }, 400);
      }
      // Only establish an authenticated cookie when Supabase grants a session.
      if (session && user?.email) {
        replaceSession(c, createUserSession(user.email));
        return redirectHome(c);
      }
      return authPage(c, mode, {
        configured: true,
        notice:
          "Account created. Please check your email to confirm your address before signing in.",
        email: parsed.email,
      });
    } catch (err) {
      log("error", "auth provider request failed", {
        mode,
        error: err instanceof Error ? err.message : String(err),
      });
      return authPage(c, mode, {
        configured: true,
        error: "Authentication service is unavailable. Please try again.",
        email: parsed.email,
      }, 502);
    }
  };

  app.get("/sign-in", (c) => authPage(c, "In"));
  app.post("/sign-in", (c) => handleAuthPost(c, "In"));
  app.get("/sign-up", (c) => authPage(c, "Up"));
  app.post("/sign-up", (c) => handleAuthPost(c, "Up"));

  app.get("/sign-out", (c) => {
    const session = c.get("session");
    if (!session.email) return redirectHome(c);
    return render(
      c,
      pages.signOut({ csrfToken: session.csrfToken, userEmail: session.email }),
    );
  });

  app.post("/sign-out", async (c) => {
    const session = c.get("session");
    const form = await readForm(c);
    if (!(await verifyCsrfToken(session.csrfToken, form?.get("csrfToken")))) {
      return render(
        c,
        pages.signOut({
          csrfToken: session.csrfToken,
          userEmail: session.email,
          error: "Invalid or expired CSRF token.",
        }),
        403,
      );
    }
    replaceSession(c, createAnonymousSession());
    return redirectHome(c);
  });

  app.get("/healthz", (c) =>
    c.json({
      ok: true,
      authConfigured: auth.isConfigured(c.env),
      sessionSecretConfigured: isStrongSecret(c.env.SESSION_SECRET),
    }));

  app.notFound((c) => {
    const session = c.get("session") ?? createAnonymousSession();
    return render(
      c,
      pages.notFound({
        csrfToken: session.csrfToken,
        userEmail: session.email,
      }),
      404,
    );
  });

  app.onError((err, c) => {
    if (err instanceof PayloadTooLargeError) {
      return c.text("Payload too large", 413);
    }
    log("error", "unhandled error", {
      path: c.req.path,
      method: c.req.method,
      error: err instanceof Error ? err.message : String(err),
    });
    return render(c, pages.error(), 500);
  });

  return app;
}
