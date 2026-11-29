/**
 * Cloudflare Worker entrypoint. Only the default handler is exported here;
 * the Hono app factory and helpers live in ./app so tests can import them.
 */
import { createApp } from "./app";

const app = createApp();

export default {
  fetch: (request, env, ctx) => app.fetch(request, env, ctx),
} satisfies ExportedHandler<Env>;
