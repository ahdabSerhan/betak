import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Node's environment, typed here so the config needs no extra Node type package.
declare const process: { env: Record<string, string | undefined> };

// Pages live at real paths (/sofas, /product/…), so files are linked from the site root.
// The Claude preview is built with SITE_BASE=./ and then uses #routes instead.
export default defineConfig({
  base: process.env.SITE_BASE ?? "/",
  plugins: [react()],
  // A new value on every build, so photos that keep their file name (furniture cutouts) are fetched fresh after a deploy.
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },
  // In development the AI assistant and search ask the live site's server (override with AI_SERVER),
  // so they answer like the real site; orders and the admin go to a local server/server.mjs.
  server: {
    proxy: {
      "/api/designer": { target: process.env.AI_SERVER ?? "https://betak-website-230492521256.me-west1.run.app", changeOrigin: true },
      "/api": "http://localhost:8080",
    },
  },
});
