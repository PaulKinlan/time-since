import { Head } from "$fresh/runtime.ts";
import type { Handlers, PageProps } from "$fresh/server.ts";
import Header from "components/Header.tsx";
import AuthForm from "islands/AuthForm.tsx";
import { parseAuthForm } from "lib/auth.ts";
import type { AppState } from "lib/props.ts";
import { getAuthClient, isAuthConfigured } from "lib/supabase.ts";

interface SignUpData {
  csrfToken: string;
  configured: boolean;
  userEmail?: string;
  error?: string;
  notice?: string;
  email?: string;
}

export const handler: Handlers<SignUpData, AppState> = {
  GET(_req, ctx) {
    return ctx.render({
      csrfToken: ctx.state.session.csrfToken,
      configured: isAuthConfigured(),
      userEmail: ctx.state.session.email,
    });
  },
  async POST(req, ctx) {
    const parsed = await parseAuthForm(req, ctx.state.session.csrfToken, 6);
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

    const { data: { user, session }, error } = await client.auth.signUp({
      email: parsed.email,
      password: parsed.password,
    });

    if (error != null) {
      return ctx.render(
        {
          csrfToken: ctx.state.session.csrfToken,
          configured: true,
          userEmail: ctx.state.session.email,
          error: error.message,
          email: parsed.email,
        },
        { status: 400 },
      );
    }

    // Only establish an authenticated cookie when Supabase grants an active session.
    if (session && user?.email) {
      ctx.state.setSessionEmail(user.email);
      return new Response(null, {
        status: 303,
        headers: { location: "/" },
      });
    }

    return ctx.render({
      csrfToken: ctx.state.session.csrfToken,
      configured: true,
      userEmail: ctx.state.session.email,
      notice:
        "Account created. Please check your email to confirm your address before signing in.",
      email: parsed.email,
    });
  },
};

export default function SignUp({ data }: PageProps<SignUpData>) {
  return (
    <>
      <Head>
        <title>Sign Up — Time Since</title>
      </Head>
      <Header
        active="/sign-up"
        userEmail={data.userEmail}
        csrfToken={data.csrfToken}
      />
      <main
        id="main-content"
        tabIndex={-1}
        class="p-6 mx-auto max-w-screen-md"
      >
        <AuthForm
          mode="Up"
          csrfToken={data.csrfToken}
          configured={data.configured}
          error={data.error}
          notice={data.notice}
          email={data.email}
        />
        <p class="mt-4 text-center text-sm text-gray-700">
          If you already have an account,{" "}
          <a
            href="/sign-in"
            class="text-blue-700 underline hover:text-blue-900"
          >
            Sign in
          </a>
          .
        </p>
      </main>
    </>
  );
}
