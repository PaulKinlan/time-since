import type { PageProps } from "$fresh/server.ts";

export default function App({ Component }: PageProps) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Time Since</title>
      </head>
      <body class="bg-gray-50 text-gray-900 min-h-screen">
        <a
          href="#main-content"
          class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:text-blue-700 focus:px-4 focus:py-2 focus:rounded focus:ring-2 focus:ring-blue-600"
        >
          Skip to main content
        </a>
        <Component />
      </body>
    </html>
  );
}
