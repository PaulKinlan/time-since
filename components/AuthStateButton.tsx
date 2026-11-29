type Props = {
  signedIn: boolean;
  csrfToken: string;
};

export default function AuthStateButton({ signedIn, csrfToken }: Props) {
  if (signedIn) {
    return (
      <form method="POST" action="/sign-out">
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
}
