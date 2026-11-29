import { Head } from "$fresh/runtime.ts";
import type { Handlers, PageProps } from "$fresh/server.ts";
import Header from "components/Header.tsx";
import type { AppState } from "lib/props.ts";
import { isAuthConfigured } from "lib/supabase.ts";

interface HomeData {
  email?: string;
  csrfToken: string;
  configured: boolean;
}

export const handler: Handlers<HomeData, AppState> = {
  GET(_req, ctx) {
    return ctx.render({
      email: ctx.state.session.email,
      csrfToken: ctx.state.session.csrfToken,
      configured: isAuthConfigured(),
    });
  },
};

export default function Home({ data }: PageProps<HomeData>) {
  return (
    <>
      <Head>
        <title>Time Since</title>
      </Head>
      <Header
        active="/"
        userEmail={data.email}
        csrfToken={data.csrfToken}
      />
      <main
        id="main-content"
        tabIndex={-1}
        class="p-6 mx-auto max-w-screen-md"
      >
        <h1 class="text-3xl font-bold text-gray-900 mb-4">Time Since</h1>
        {data.email
          ? (
            <p class="my-4 text-lg text-gray-800">
              Hello, <strong>{data.email}</strong>! You are signed in.
            </p>
          )
          : (
            <p class="my-4 text-lg text-gray-800">
              Hello, stranger!{" "}
              <a
                href="/sign-in"
                class="text-blue-700 underline hover:text-blue-900"
              >
                Sign in
              </a>{" "}
              or{" "}
              <a
                href="/sign-up"
                class="text-blue-700 underline hover:text-blue-900"
              >
                sign up
              </a>{" "}
              to get started.
            </p>
          )}
        {!data.configured
          ? (
            <p class="mt-4 p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-sm">
              Note: <code>SUPABASE_URL</code> and <code>SUPABASE_KEY</code>{" "}
              are not configured in this environment.
            </p>
          )
          : null}
      </main>
    </>
  );
}
