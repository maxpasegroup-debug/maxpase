import express, { type ErrorRequestHandler } from "express";
import { verifyPortalContext } from "./services/portals/context-proof";
import { api } from "./routes/api";
import { forms } from "./routes/forms";
import { hostName, localHost, siteByHost } from "./services/portals/sites";

export function createApp() {
  const app = express();
  app.enable("case sensitive routing");
  app.disable("x-powered-by");
  app.use(async (req, res, next) => {
    let host = req.get("host") ?? null;
    const local = localHost(host);
    const railwayProbe = req.method === "GET" && req.path === "/api/ready" && hostName(host) === "healthcheck.railway.app";
    if (!local && !railwayProbe && siteByHost(host)?.id !== "jobs") { res.sendStatus(404); return; }
    const incoming = req.get("x-maxpase-portal-context");
    delete req.headers["x-maxpase-portal-context"];
    if (local && incoming) {
      const proof = await verifyPortalContext(incoming, process.env.AUTH_SECRET ?? "");
      if (proof?.site.id === "jobs") req.headers.host = host = proof.host;
    }
    req.headers["x-forwarded-host"] = host!;
    req.headers["x-maxpase-portal"] = "jobs";
    res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Content-Security-Policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" });
    next();
  });
  app.get(["/boss/login", "/staff/login"], (_req, res) => res.redirect(302, "/admin"));
  app.get(["/app/boss/nicejobs", "/app/nicejobs"], (req, res) => {
    res.redirect(302, "/admin" + req.originalUrl.slice(req.path.length));
  });
  app.use(["/api/jobs/forms", "/api/jobs/admin/forms"], forms);
  app.use(api);
  app.use("/api", (_req, res) => { res.sendStatus(404); });
  const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) { next(error); return; }
    const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
    if (status === 500) console.error("Nice Jobs HTTP controller failed", error.name);
    res.status(status).set("Cache-Control", "no-store").json({ error: status === 500 ? "Service unavailable" : "Invalid request" });
  };
  app.use(errorHandler);
  return app;
}
