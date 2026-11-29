# Time Since

A Fresh + Deno web application with HMAC-signed `HttpOnly` cookie sessions, CSRF
protection, and optional Supabase authentication (`/sign-in`, `/sign-up`,
`/sign-out`).

## Requirements

- [Deno](https://deno.com/) 2.x (`deno 2.9.0` tested)

## Environment Variables

Authentication uses Supabase when configured (all routes render cleanly without
them in local dev):

- `SUPABASE_URL`: Your Supabase project URL
- `SUPABASE_KEY`: Your Supabase anon/public API key
- `SESSION_SECRET`: Recommended (>=16 characters) secret for signing session
  cookies in production (an ephemeral key is generated automatically in
  development if omitted)

## Usage

Start the development server:

```sh
deno task start
```

Or build and run in production mode:

```sh
deno task build
deno task preview
```

Then open <http://localhost:8000/>.

## Checks & Tests

```sh
deno task check
deno task lint
deno task test
```
