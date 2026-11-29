import { Head } from "$fresh/runtime.ts";
import type { Handlers, PageProps } from "$fresh/server.ts";
import Header from "components/Header.tsx";
import type { AppState } from "lib/props.ts";
import { verifyCsrfToken } from "lib/session.ts";

interface SignOutData {
  csrfToken: string;
  userEmail?: string;
  error?: string;
}

export const handler: Handlers<SignOutData, AppState> = {
  GET(_req, ctx) {
    if (!ctx.state.session.email) {
      return new Response(null, {
        status: 303,
        headers: { location: "/" },
      });
    }
    return ctx.render({
      csrfToken: ctx.state.session.csrfToken,
      userEmail: ctx.state.session.email,
    });
  },
  async POST(req, ctx) {
    const form = await req.formData();
    if (!verifyCsrfToken(ctx.state.session.csrfToken, form.get("csrfToken"))) {
      return ctx.render(
        {
          csrfToken: ctx.state.session.csrfToken,
          userEmail: ctx.state.session.email,
          error: "Invalid or expired CSRF token.",
        },
        { status: 403 },
      );
    }

    ctx.state.resetSession();
    return new Response(null, {
      status: 303,
      headers: { location: "/" },
    });
  },
};

export default function SignOut({ data }: PageProps<SignOutData>) {
  return (
    <>
      <Head>
        <title>Sign Out — Time Since</title>
      </Head>
      <Header
        active="/sign-out"
        userEmail={data.userEmail}
        csrfToken={data.csrfToken}
      />
      <main
        id="main-content"
        tabIndex={-1}
        class="p-6 mx-auto max-w-screen-md"
      >
        <div class="w-full max-w-md mx-auto bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
          <h1 class="text-2xl font-bold text-gray-900">Sign Out</h1>
          {data.error
            ? (
              <p
                role="alert"
                class="p-3 rounded-lg border border-red-300 bg-red-50 text-red-900 text-sm"
              >
                {data.error}
              </p>
            )
            : null}
          <p class="text-sm text-gray-700">
            Signed in as{" "}
            <strong>{data.userEmail}</strong>. Confirm below to sign out.
          </p>
          <form method="POST" action="/sign-out">
            <input type="hidden" name="csrfToken" value={data.csrfToken} />
            <button
              type="submit"
              class="px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Confirm Sign Out
            </button>
          </form>
        </div>
      </main>
    </>
  );
}
