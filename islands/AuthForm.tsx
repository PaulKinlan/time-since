import { useState } from "preact/hooks";

type Props = {
  mode: "In" | "Up";
  csrfToken: string;
  error?: string;
  notice?: string;
  email?: string;
  configured?: boolean;
};

export default function AuthForm(
  { mode, csrfToken, error, notice, email, configured = true }: Props,
) {
  const [showPassword, setShowPassword] = useState(false);
  const isSignIn = mode === "In";
  const title = isSignIn ? "Sign In" : "Create Account";
  const action = isSignIn ? "/sign-in" : "/sign-up";
  const passwordAutocomplete = isSignIn ? "current-password" : "new-password";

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

      <form method="POST" action={action} class="flex flex-col gap-4">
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
            inputMode="email"
            autoComplete="email"
            required
            defaultValue={email ?? ""}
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
              aria-pressed={showPassword}
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((prev) => !prev)}
              class="text-xs font-medium text-blue-700 hover:text-blue-900 underline rounded px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {showPassword ? "Hide" : "Show"}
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
            type={showPassword ? "text" : "password"}
            name="password"
            autoComplete={passwordAutocomplete}
            required
            minLength={isSignIn ? 1 : 6}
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
}
