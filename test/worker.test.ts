import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

// Integration tests against the deployed Worker entrypoint (default export),
// including the Workers Static Assets layer built by `vite build` into ./dist.
describe("worker entrypoint + static assets", () => {
  it("serves the SSR home page through the default export", async () => {
    const res = await exports.default.fetch("http://localhost/");
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("HttpOnly");
    const html = await res.text();
    expect(html).toContain("Time Since");
  });

  // Workers Static Assets (./dist, built by `vite build`) via the ASSETS binding.
  it("serves the logo, built CSS and client script as static assets", async () => {
    const logo = await env.ASSETS.fetch("http://localhost/logo.svg");
    expect(logo.status).toBe(200);
    expect(logo.headers.get("content-type")).toMatch(/^image\/svg\+xml/);
    await logo.arrayBuffer();

    const css = await env.ASSETS.fetch("http://localhost/assets/app.css");
    expect(css.status).toBe(200);
    expect(css.headers.get("content-type")).toMatch(/^text\/css/);
    const cssText = await css.text();
    // Tailwind utilities used by the views were generated.
    expect(cssText).toContain(".bg-blue-700");
    expect(cssText).toContain(".sr-only");

    const js = await env.ASSETS.fetch("http://localhost/assets/app.js");
    expect(js.status).toBe(200);
    expect(await js.text()).toContain("data-password-toggle");
  });

  it("falls through to the Worker 404 page for unknown paths", async () => {
    const res = await exports.default.fetch("http://localhost/nope");
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("Page not found");
  });
});
