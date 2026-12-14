import type { NextConfig } from "next";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const serverEnv = resolve(__dirname, "../server/.env");
if (existsSync(serverEnv)) process.loadEnvFile(serverEnv);

const nextConfig: NextConfig = {
  agentRules: false,
  // Keep the listener's original loopback address for development rewrites.
  skipProxyUrlNormalize: process.env.NODE_ENV === "development",
  logging: { serverFunctions: false },
  turbopack: { root: resolve(__dirname, "..") },
  outputFileTracingRoot: resolve(__dirname, ".."),
  outputFileTracingExcludes: { "/*": ["../server/.env*", "../server/.private/**", "../server/.local/**", ".next-dev/**", "../.aws/**", "../.codex/**"] },
  outputFileTracingIncludes: { "/*": ["../server/assets/introductions/*.mp3", "../server/assets/introductions/*.mp4"] },
  images: { qualities: [75, 90] },
  // Keep each development server’s build and lock files on the project drive.
  distDir: process.env.NODE_ENV === "development" ? `.next-dev/${Number(process.env.PORT) || 3000}` : ".next",
  // Keep client and server actions tied to the Railway build that served them.
  deploymentId: process.env.RAILWAY_DEPLOYMENT_ID ?? process.env.RAILWAY_GIT_COMMIT_SHA,
  experimental: {
    // Keep development diagnostics with their server-rendered response on gateway view changes.
    reactDebugChannel: false,
    cpus: 2,
    externalDir: true,
    // Leave room for the controller to detect oversize streams forwarded by the proxy.
    proxyClientMaxBodySize: "251mb",
    serverActions: { allowedOrigins: ["nicejobs.online", "www.nicejobs.online"] }
  },
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" }
    ] }, { source: "/app/:path*", headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }] }];
  }
};

export default nextConfig;
