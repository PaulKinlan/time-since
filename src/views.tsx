/** @jsxImportSource hono/jsx */
import type { Child, FC } from "hono/jsx";

export const STYLESHEET_PATH = "/assets/app.css";
export const SCRIPT_PATH = "/assets/app.js";

export const Layout: FC<{ title: string; children?: Child }> = (
  { title, children },
) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <meta name="color-scheme" content="light" />
      <title>{title}</title>
      <link rel="icon" href="/favicon.ico" />
      <link rel="stylesheet" href={STYLESHEET_PATH} />
      <script type="module" src={SCRIPT_PATH}></script>
    </head>
    <body class="bg-gray-50 text-gray-900 min-h-screen">
      <a
        href="#main-content"
        class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:text-blue-700 focus:px-4 focus:py-2 focus:rounded focus:ring-2 focus:ring-blue-600"
      >
        Skip to main content
      </a>
      {children}
    </body>
  </html>
);

export const AuthStateButton: FC<{ signedIn: boolean; csrfToken: string }> = (
  { signedIn, csrfToken },
) => {
  if (signedIn) {
    return (
      <form method="post" action="/sign-out">
        <input type="hidden" name="csrfToken" value={csrfToken} />
        <button
          type="submit"
          class="px-4 py-2 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 active:bg-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
        >
          Sign Out
        </button>
      </form>
    );
  }
  return (
    <a
      href="/sign-in"
      class="inline-block px-4 py-2 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 active:bg-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
    >
      Sign In
    </a>
  );
};

export const Header: FC<
  { active?: string; userEmail?: string; csrfToken: string }
> = ({ active, userEmail, csrfToken }) => {
  const menus = [{ name: "Home", href: "/" }];
  return (
    <header class="bg-white border-b border-gray-200">
      <div class="max-w-screen-md mx-auto py-4 px-4 flex flex-col sm:flex-row sm:items-center gap-4">
        <div class="flex items-center flex-1">
          <a
            href="/"
            class="inline-flex items-center gap-2 text-2xl font-bold text-gray-900 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <img src="/logo.svg" alt="" width="32" height="32" />
            <span>Time Since</span>
          </a>
        </div>
        <nav aria-label="Primary">
          <ul class="flex items-center gap-6">
            {menus.map((menu) => (
              <li>
                <a
                  href={menu.href}
                  aria-current={menu.href === active ? "page" : undefined}
                  class={`text-gray-700 hover:text-gray-950 py-1 border-gray-800 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    menu.href === active ? "font-bold border-b-2" : ""
                  }`}
                >
                  {menu.name}
                </a>
              </li>
            ))}
            <li>
              <AuthStateButton
                signedIn={Boolean(userEmail)}
                csrfToken={csrfToken}
              />
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
};

const Main: FC<{ children?: Child }> = ({ children }) => (
  <main id="main-content" tabindex={-1} class="p-6 mx-auto max-w-screen-md">
    {children}
  </main>
);

export interface HomeProps {
  email?: string;
  csrfToken: string;
  configured: boolean;
}

export const HomePage: FC<HomeProps> = ({ email, csrfToken, configured }) => (
  <Layout title="Time Since">
    <Header active="/" userEmail={email} csrfToken={csrfToken} />
    <Main>
      <h1 class="text-3xl font-bold text-gray-900 mb-4">Time Since</h1>
      {email
        ? (
          <p class="my-4 text-lg text-gray-800">
            Hello, <strong>{email}</strong>! You are signed in.
          </p>
        )
        : (
          <p class="my-4 text-lg text-gray-800">
            Hello, stranger!{" "}
            <a href="/sign-in" class="text-blue-700 underline hover:text-blue-900">
              Sign in
            </a>{" "}
            or{" "}
            <a href="/sign-up" class="text-blue-700 underline hover:text-blue-900">
              sign up
            </a>{" "}
            to get started.
          </p>
        )}
      {!configured
        ? (
          <p class="mt-4 p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-sm">
            Note: <code>SUPABASE_URL</code> and <code>SUPABASE_KEY</code>{" "}
            are not configured in this environment.
          </p>
        )
        : null}
    </Main>
  </Layout>
);

export interface AuthFormProps {
  mode: "In" | "Up";
  csrfToken: string;
  configured: boolean;
  error?: string;
  notice?: string;
  email?: string;
}

export const AuthForm: FC<AuthFormProps> = (
  { mode, csrfToken, error, notice, email, configured },
) => {
  const isSignIn = mode === "In";
  const title = isSignIn ? "Sign In" : "Create Account";
  const action = isSignIn ? "/sign-in" : "/sign-up";
  return (
    <div class="w-full max-w-md mx-auto bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
      <h1 class="text-2xl font-bold text-gray-900 mb-4">{title}</h1>

      {!configured
        ? (
          <div
            role="status"
            class="mb-4 p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-sm"
          >
            Authentication is not configured. Set <code>SUPABASE_URL</code> and
            {" "}
            <code>SUPABASE_KEY</code>{" "}
            environment variables to enable sign-in and sign-up.
          </div>
        )
        : null}

      {error
        ? (
          <div
            role="alert"
            class="mb-4 p-3 rounded-lg border border-red-300 bg-red-50 text-red-900 text-sm"
          >
            {error}
          </div>
        )
        : null}

      {notice
        ? (
          <div
            aria-live="polite"
            class="mb-4 p-3 rounded-lg border border-green-300 bg-green-50 text-green-900 text-sm"
          >
            {notice}
          </div>
        )
        : null}

      <form method="post" action={action} class="flex flex-col gap-4">
        <input type="hidden" name="csrfToken" value={csrfToken} />

        <div>
          <label
            for="auth-email"
            class="block mb-1.5 text-sm font-medium text-gray-900"
          >
            Email address
          </label>
          <input
            id="auth-email"
            type="email"
            name="email"
            inputmode="email"
            autocomplete="email"
            required
            maxlength={254}
            value={email ?? ""}
            class="w-full min-h-[44px] px-3 py-2 text-base text-gray-900 bg-white border border-gray-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
          />
        </div>

        <div>
          <div class="flex items-center justify-between mb-1.5">
            <label
              for="auth-password"
              class="text-sm font-medium text-gray-900"
            >
              Password
            </label>
            <button
              type="button"
              hidden
              data-password-toggle="auth-password"
              aria-controls="auth-password"
              aria-pressed="false"
              aria-label="Show password"
              class="text-xs font-medium text-blue-700 hover:text-blue-900 underline rounded px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Show
            </button>
          </div>
          {!isSignIn
            ? (
              <p id="password-hint" class="text-xs text-gray-600 mb-1.5">
                Must be at least 6 characters.
              </p>
            )
            : null}
          <input
            id="auth-password"
            type="password"
            name="password"
            autocomplete={isSignIn ? "current-password" : "new-password"}
            required
            minlength={isSignIn ? 1 : 6}
            maxlength={1024}
            aria-describedby={!isSignIn ? "password-hint" : undefined}
            class="w-full min-h-[44px] px-3 py-2 text-base text-gray-900 bg-white border border-gray-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
          />
        </div>

        <button
          type="submit"
          class="w-full min-h-[44px] px-4 py-2.5 text-base font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 active:bg-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
        >
          {title}
        </button>
      </form>
    </div>
  );
};

export interface AuthPageProps extends AuthFormProps {
  userEmail?: string;
}

export const AuthPage: FC<AuthPageProps> = (props) => {
  const isSignIn = props.mode === "In";
  return (
    <Layout title={`${isSignIn ? "Sign In" : "Sign Up"} — Time Since`}>
      <Header
        active={isSignIn ? "/sign-in" : "/sign-up"}
        userEmail={props.userEmail}
        csrfToken={props.csrfToken}
      />
      <Main>
        <AuthForm {...props} />
        <p class="mt-4 text-center text-sm text-gray-700">
          {isSignIn
            ? (
              <>
                If you don&apos;t have an account,{" "}
                <a href="/sign-up" class="text-blue-700 underline hover:text-blue-900">
                  Sign up
                </a>
                .
              </>
            )
            : (
              <>
                If you already have an account,{" "}
                <a href="/sign-in" class="text-blue-700 underline hover:text-blue-900">
                  Sign in
                </a>
                .
              </>
            )}
        </p>
      </Main>
    </Layout>
  );
};

export interface SignOutProps {
  csrfToken: string;
  userEmail?: string;
  error?: string;
}

export const SignOutPage: FC<SignOutProps> = (
  { csrfToken, userEmail, error },
) => (
  <Layout title="Sign Out — Time Since">
    <Header active="/sign-out" userEmail={userEmail} csrfToken={csrfToken} />
    <Main>
      <div class="w-full max-w-md mx-auto bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
        <h1 class="text-2xl font-bold text-gray-900">Sign Out</h1>
        {error
          ? (
            <p
              role="alert"
              class="p-3 rounded-lg border border-red-300 bg-red-50 text-red-900 text-sm"
            >
              {error}
            </p>
          )
          : null}
        {userEmail
          ? (
            <p class="text-sm text-gray-700">
              Signed in as <strong>{userEmail}</strong>. Confirm below to sign
              out.
            </p>
          )
          : null}
        <form method="post" action="/sign-out">
          <input type="hidden" name="csrfToken" value={csrfToken} />
          <button
            type="submit"
            class="px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Confirm Sign Out
          </button>
        </form>
      </div>
    </Main>
  </Layout>
);

export const NotFoundPage: FC<{ csrfToken: string; userEmail?: string }> = (
  { csrfToken, userEmail },
) => (
  <Layout title="Not Found — Time Since">
    <Header userEmail={userEmail} csrfToken={csrfToken} />
    <Main>
      <h1 class="text-3xl font-bold text-gray-900 mb-4">404 — Page not found</h1>
      <p class="my-4 text-lg text-gray-800">
        The page you were looking for doesn&apos;t exist.{" "}
        <a href="/" class="text-blue-700 underline hover:text-blue-900">
          Go back home
        </a>
        .
      </p>
    </Main>
  </Layout>
);

export const ErrorPage: FC = () => (
  <Layout title="Error — Time Since">
    <main id="main-content" tabindex={-1} class="p-6 mx-auto max-w-screen-md">
      <h1 class="text-3xl font-bold text-gray-900 mb-4">Something went wrong</h1>
      <p class="my-4 text-lg text-gray-800">
        Please try again later.{" "}
        <a href="/" class="text-blue-700 underline hover:text-blue-900">
          Go back home
        </a>
        .
      </p>
    </main>
  </Layout>
);

/** Plain-function page renderers so the (non-JSX) worker module can call them. */
export const pages = {
  home: (props: HomeProps) => <HomePage {...props} />,
  auth: (props: AuthPageProps) => <AuthPage {...props} />,
  signOut: (props: SignOutProps) => <SignOutPage {...props} />,
  notFound: (props: { csrfToken: string; userEmail?: string }) => (
    <NotFoundPage {...props} />
  ),
  error: () => <ErrorPage />,
};
