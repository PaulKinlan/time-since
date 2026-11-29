import { cloudflareTest } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        // vitest-pool-workers ~0.19.1 bundles workerd 2026-07-30, which cannot
        // run the 2026-11-29 date from wrangler.jsonc; pin tests to its max.
        compatibilityDate: "2026-07-30",
        // Test-only bindings (never real secrets). Overrides any local .dev.vars.
        bindings: {
          SESSION_SECRET: "test-only-session-secret-0123456789",
          SUPABASE_URL: "",
          SUPABASE_KEY: "",
        },
      },
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
  },
});
