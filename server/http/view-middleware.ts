import type { RequestHandler } from "express";

import { signPortalContext } from "../services/portals/context-proof";
import { siteByHost } from "../services/portals/sites";

const portalRoutes = new Set([
  "activate", "activate-pin", "admin", "contact", "enquire", "content", "gateway", "intro-media", "intro-media-draft",
  "intro-session", "intro-video", "legacy-recovery", "login", "offers", "opportunities",
  "privacy", "reset-password", "signup", "terms", "verify-email"
]);

export function publicAssetPath(path: string) {
  return path.startsWith("/images/") || path === "/training/review-job-materials.mp3" || path === "/favicon.ico";
}

export function portalViewPath(path: string, browserPage = false) {
  if (path.startsWith("/_next/") || publicAssetPath(path) ||
      path === "/sites/jobs" || path.startsWith("/sites/jobs/")) {
    return path;
  }
  if (path === "/" || path === "/aira/apply" || portalRoutes.has(path.split("/")[1])) {
    return "/sites/jobs" + (path === "/" ? "" : path);
  }
  return browserPage ? "/sites/jobs/page-not-found" : null;
}

export const routeView: RequestHandler = async (req, res, next) => {
  const destination = portalViewPath(req.path, req.method === "GET" && !!req.get("accept")?.includes("text/html"));
  if (!destination) { res.sendStatus(404); return; }
  const host = req.get("host");
  const site = siteByHost(host ?? null);
  if (host && site?.id === "jobs" && destination.startsWith("/sites/jobs") && process.env.AUTH_SECRET) {
    req.headers["x-maxpase-portal-context"] = await signPortalContext(site, host, process.env.AUTH_SECRET);
  }
  if (destination !== req.path) {
    req.url = destination + req.url.slice(req.path.length);
    res.set("Cache-Control", "private, no-store");
  }
  next();
};
