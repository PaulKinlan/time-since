import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Builds the client-side CSS (Tailwind, scanned from src/**/*.tsx) and the
// progressive-enhancement script into ./dist with stable names, alongside the
// files in ./public. The Worker serves ./dist through Workers Static Assets.
export default defineConfig({
  publicDir: "public",
  plugins: [tailwindcss()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    manifest: false,
    cssCodeSplit: false,
    rollupOptions: {
      input: "client/entry.ts",
      output: {
        entryFileNames: "assets/app.js",
        chunkFileNames: "assets/[name].js",
        assetFileNames: (asset) =>
          asset.names?.some((n) => n.endsWith(".css"))
            ? "assets/app.css"
            : "assets/[name][extname]",
      },
    },
  },
});
