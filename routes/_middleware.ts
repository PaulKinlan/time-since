import type { FreshContext } from "$fresh/server.ts";
import type { AppState } from "lib/props.ts";
import {
  createAnonymousSession,
  generateCsrfToken,
  getSessionFromRequest,
  writeSessionCookie,
} from "lib/session.ts";

export async function handler(
  req: Request,
  ctx: FreshContext<AppState>,
): Promise<Response> {
  const existing = await getSessionFromRequest(req);
  const isNew = existing === null;
  ctx.state.session = existing ?? createAnonymousSession();
  ctx.state.sessionDirty = isNew;

  ctx.state.setSessionEmail = (email?: string) => {
    ctx.state.session = {
      email,
      csrfToken: generateCsrfToken(),
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7,
    };
    ctx.state.sessionDirty = true;
  };

  ctx.state.resetSession = () => {
    ctx.state.session = createAnonymousSession();
    ctx.state.sessionDirty = true;
  };

  const resp = await ctx.next();
  if (!ctx.state.sessionDirty) {
    return resp;
  }

  const headers = new Headers(resp.headers);
  await writeSessionCookie(headers, req, ctx.state.session);
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers,
  });
}
