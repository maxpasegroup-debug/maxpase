import { defineConfig } from "vitest/config";

export default defineConfig({
  root: new URL("../", import.meta.url).pathname,
  cacheDir: new URL("./node_modules/.vite", import.meta.url).pathname,
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    api: false,
    environment: "node",
    env: { NICEJOBS_WELCOME_STORAGE: "package" },
    include: ["client/tests/**/*.test.ts", "server/tests/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/.local/**", "**/.next*/**"],
    globals: true
  },
  resolve: {
    alias: {
      "@demo": new URL("../seed-data/nicejobs", import.meta.url).pathname,
      "@admin": new URL("../admin", import.meta.url).pathname,
      "@client": new URL("../client/src", import.meta.url).pathname,
      "@server": new URL(".", import.meta.url).pathname
    }
  }
});
