import { createClient } from "@supabase/supabase-js";
import { loadSync } from "@std/dotenv";

// Load optional .env without failing if absent.
try {
  loadSync({ export: true });
} catch {
  // Ignore missing or unreadable .env in production/tests.
}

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

let cachedClient: AuthClient | null = null;
let overrideClient: AuthClient | null | undefined = undefined;

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/** Returns true when SUPABASE_URL and SUPABASE_KEY are configured (or a test client is injected). */
export function isAuthConfigured(): boolean {
  if (overrideClient !== undefined) {
    return overrideClient !== null;
  }
  const url = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
  const key = Deno.env.get("SUPABASE_KEY")?.trim() ?? "";
  return isValidHttpUrl(url) && key.length > 0;
}

/** Returns a lazily initialized Supabase auth client, or null when unconfigured. */
export function getAuthClient(): AuthClient | null {
  if (overrideClient !== undefined) {
    return overrideClient;
  }
  if (cachedClient) {
    return cachedClient;
  }

  const url = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
  const key = Deno.env.get("SUPABASE_KEY")?.trim() ?? "";
  if (!isValidHttpUrl(url) || key.length === 0) {
    return null;
  }

  cachedClient = createClient(url, key) as unknown as AuthClient;
  return cachedClient;
}

/** Overrides the auth client for automated testing. Pass undefined to reset. */
export function setAuthClientForTesting(
  client: AuthClient | null | undefined,
): void {
  overrideClient = client;
}
