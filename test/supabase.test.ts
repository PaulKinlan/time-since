import { describe, expect, it } from "vitest";
import {
  createSupabaseAuthClient,
  getSupabaseCredentials,
} from "../src/supabase";

const CONFIG = {
  SUPABASE_URL: "https://project.supabase.co/",
  SUPABASE_KEY: "public-anon-key",
};

function recordingFetch(
  respond: (url: string, init: RequestInit) => Response,
): { fetch: typeof fetch; calls: { url: string; init: RequestInit }[] } {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string"
      ? input
      : input instanceof URL
      ? input.href
      : input.url;
    calls.push({ url, init: init ?? {} });
    return respond(url, init ?? {});
  }) as typeof fetch;
  return { fetch: impl, calls };
}

describe("optional Supabase configuration", () => {
  it("is disabled when URL or key is missing/invalid", () => {
    expect(getSupabaseCredentials({})).toBeNull();
    expect(getSupabaseCredentials({ SUPABASE_URL: "", SUPABASE_KEY: "k" }))
      .toBeNull();
    expect(
      getSupabaseCredentials({ SUPABASE_URL: "not a url", SUPABASE_KEY: "k" }),
    ).toBeNull();
    expect(
      getSupabaseCredentials({
        SUPABASE_URL: "ftp://x.example",
        SUPABASE_KEY: "k",
      }),
    ).toBeNull();
    expect(
      getSupabaseCredentials({
        SUPABASE_URL: "https://x.supabase.co",
        SUPABASE_KEY: "  ",
      }),
    ).toBeNull();
    expect(createSupabaseAuthClient({})).toBeNull();
  });

  it("calls the GoTrue password grant endpoint with the anon key", async () => {
    const { fetch, calls } = recordingFetch(() =>
      Response.json({
        access_token: "at",
        refresh_token: "rt",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: "u1", email: "alice@example.com", aud: "authenticated" },
      })
    );
    const client = createSupabaseAuthClient(CONFIG, fetch)!;
    const res = await client.auth.signInWithPassword({
      email: "alice@example.com",
      password: "correct-horse",
    });
    expect(res.error).toBeNull();
    expect(res.data.user?.email).toBe("alice@example.com");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "https://project.supabase.co/auth/v1/token?grant_type=password",
    );
    const headers = new Headers(calls[0].init.headers);
    expect(headers.get("apikey")).toBe("public-anon-key");
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({
      email: "alice@example.com",
      password: "correct-horse",
    });
  });

  it("maps GoTrue errors to a message", async () => {
    const { fetch } = recordingFetch(() =>
      Response.json(
        { error: "invalid_grant", error_description: "Invalid login credentials" },
        { status: 400 },
      )
    );
    const client = createSupabaseAuthClient(CONFIG, fetch)!;
    const res = await client.auth.signInWithPassword({
      email: "alice@example.com",
      password: "nope",
    });
    expect(res.data.user).toBeNull();
    expect(res.error?.message).toBe("Invalid login credentials");
  });

  it("signs up via the GoTrue signup endpoint", async () => {
    const { fetch, calls } = recordingFetch(() =>
      Response.json({
        id: "u2",
        email: "pending@example.com",
        aud: "authenticated",
        confirmation_sent_at: new Date().toISOString(),
      })
    );
    const client = createSupabaseAuthClient(CONFIG, fetch)!;
    const res = await client.auth.signUp({
      email: "pending@example.com",
      password: "secret123",
    });
    expect(res.error).toBeNull();
    expect(res.data.session).toBeNull();
    expect(res.data.user?.email).toBe("pending@example.com");
    expect(calls[0].url).toBe("https://project.supabase.co/auth/v1/signup");
  });
});
