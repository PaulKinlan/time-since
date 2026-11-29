import { AuthClient as GoTrueClient } from "@supabase/auth-js";

export interface AuthUser {
  email?: string;
}

export interface AuthSession {
  access_token?: string;
}

export interface AuthResult {
  data: {
    user: AuthUser | null;
    session: AuthSession | null;
  };
  error: { message: string } | null;
}

/** Minimal Supabase auth surface used by the app (mockable in tests). */
export interface AuthClient {
  auth: {
    signInWithPassword(credentials: {
      email: string;
      password: string;
    }): Promise<AuthResult>;
    signUp(credentials: {
      email: string;
      password: string;
    }): Promise<AuthResult>;
  };
}

export interface SupabaseConfig {
  SUPABASE_URL?: string;
  SUPABASE_KEY?: string;
}

/** Produces an auth client for a request, or null when unconfigured. */
export type AuthClientFactory = (env: SupabaseConfig) => AuthClient | null;

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/** Returns validated Supabase credentials, or null when not configured. */
export function getSupabaseCredentials(
  env: SupabaseConfig,
): { url: string; key: string } | null {
  const url = env.SUPABASE_URL?.trim() ?? "";
  const key = env.SUPABASE_KEY?.trim() ?? "";
  if (!isValidHttpUrl(url) || key.length === 0) return null;
  return { url, key };
}

/**
 * Default factory: a per-request, stateless Supabase Auth (GoTrue) client
 * with no session persistence. Uses `@supabase/auth-js` directly (the auth
 * module of supabase-js) to keep the Worker bundle small.
 */
export function createSupabaseAuthClient(
  env: SupabaseConfig,
  fetchImpl?: typeof fetch,
): AuthClient | null {
  const creds = getSupabaseCredentials(env);
  if (!creds) return null;
  const client = new GoTrueClient({
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
    url: `${creds.url.replace(/\/+$/, "")}/auth/v1`,
    headers: { apikey: creds.key, Authorization: `Bearer ${creds.key}` },
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  });
  return {
    auth: {
      async signInWithPassword(credentials) {
        const { data, error } = await client.signInWithPassword(
          credentials,
        );
        return {
          data: { user: data.user ?? null, session: data.session ?? null },
          error: error ? { message: error.message } : null,
        };
      },
      async signUp(credentials) {
        const { data, error } = await client.signUp(credentials);
        return {
          data: { user: data.user ?? null, session: data.session ?? null },
          error: error ? { message: error.message } : null,
        };
      },
    },
  };
}

export const supabaseAuthClientFactory: AuthClientFactory = (env) =>
  createSupabaseAuthClient(env);
