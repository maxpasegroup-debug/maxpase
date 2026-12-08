import type { RequestHandler } from "express";
import { RequestCookies } from "@edge-runtime/cookies";
import { validCsrf } from "../services/security/csrf";
import { validateActionOrigin } from "../services/security/origin";
import { jobsWorkspaceForPath } from "../services/portals/jobs-workspace";

export const requireBrowserCsrf: RequestHandler = (req, res, next) => {
  try {
    validateActionOrigin(req.get("origin") ?? null, req.get("host") ?? null);
    const jar = new RequestCookies(new Headers({ cookie: req.get("cookie") ?? "" }));
    if (validCsrf(jar, req.get("x-csrf-token"), jobsWorkspaceForPath(req.originalUrl.split("?")[0]))) { next(); return; }
  } catch { /* Respond identically for invalid origin, cookie or token. */ }
  res.status(403).set("Cache-Control", "no-store").json({ error: "Refresh this page and try again." });
};
