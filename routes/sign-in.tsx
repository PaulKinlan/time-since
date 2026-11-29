import { Head } from "$fresh/runtime.ts";
import type { Handlers, PageProps } from "$fresh/server.ts";
import Header from "components/Header.tsx";
import AuthForm from "islands/AuthForm.tsx";
import { parseAuthForm } from "lib/auth.ts";
import type { AppState } from "lib/props.ts";
import { getAuthClient, isAuthConfigured } from "lib/supabase.ts";

export interface AuthPageData {
  csrfToken: string;
  configured: boolean;
  userEmail?: string;
  error?: string;
  email?: string;
}

export const handler: Handlers<AuthPageData, AppState> = {
  GET(_req, ctx) {
    return ctx.render({
      csrfToken: ctx.state.session.csrfToken,
      configured: isAuthConfigured(),
      userEmail: ctx.state.session.email,
    });
  },
  async POST(req, ctx) {
    const parsed = await parseAuthForm(req, ctx.state.session.csrfToken, 1);
    if (!parsed.ok) {
      return ctx.render(
        {
          csrfToken: ctx.state.session.csrfToken,
          configured: isAuthConfigured(),
          userEmail: ctx.state.session.email,
          error: parsed.error,
          email: parsed.email,
        },
        { status: parsed.status },
      );
    }

    const client = getAuthClient();
    if (!client) {
      return ctx.render(
        {
          csrfToken: ctx.state.session.csrfToken,
          configured: false,
          userEmail: ctx.state.session.email,
          error: "Authentication service is not configured.",
          email: parsed.email,
        },
        { status: 503 },
      );
    }

    const { data: { user }, error } = await client.auth.signInWithPassword({
      email: parsed.email,
      password: parsed.password,
    });

    if (error != null || !user?.email) {
      return ctx.render(
        {
          csrfToken: ctx.state.session.csrfToken,
          configured: true,
          userEmail: ctx.state.session.email,
          error: error?.message ?? "Invalid email or password.",
          email: parsed.email,
        },
        { status: 401 },
      );
    }

    ctx.state.setSessionEmail(user.email);
    return new Response(null, {
      status: 303,
      headers: { location: "/" },
    });
  },
};

export default function SignIn({ data }: PageProps<AuthPageData>) {
  return (
    <>
      <Head>
        <title>Sign In — Time Since</title>
      </Head>
      <Header
        active="/sign-in"
        userEmail={data.userEmail}
        csrfToken={data.csrfToken}
      />
      <main
        id="main-content"
        tabIndex={-1}
        class="p-6 mx-auto max-w-screen-md"
      >
        <AuthForm
          mode="In"
          csrfToken={data.csrfToken}
          configured={data.configured}
          error={data.error}
          email={data.email}
        />
        <p class="mt-4 text-center text-sm text-gray-700">
          If you don&apos;t have an account,{" "}
          <a
            href="/sign-up"
            class="text-blue-700 underline hover:text-blue-900"
          >
            Sign up
          </a>
          .
        </p>
      </main>
    </>
  );
}
