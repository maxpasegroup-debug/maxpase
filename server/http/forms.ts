import type { RequestHandler } from "express";
import { validFormRequest } from "../services/security/form-transport";
import { validateActionOrigin } from "../services/security/origin";
import { Navigation, requests } from "./context";
import { requestContext, setResponseCookies } from "./request";

export const verifyFormOrigin: RequestHandler = async (req, res, next) => {
  try { validateActionOrigin(req.get("origin") ?? null, req.get("host") ?? null); }
  catch { res.status(403).json({ error: "Invalid request origin" }); return; }
  if (!await validFormRequest(req.originalUrl, req.get("x-nicejobs-form-proof"))) { res.sendStatus(404); return; }
  if (!req.is("application/x-www-form-urlencoded")) { res.sendStatus(415); return; }
  next();
};

export function runForm(command: (form: FormData) => Promise<unknown>): RequestHandler {
  return async (req, res) => {
    const form = new FormData();
    for (const [name, entry] of Object.entries(req.body ?? {})) {
      for (const value of Array.isArray(entry) ? entry : [entry]) {
        if (typeof value !== "string") { res.sendStatus(400); return; }
        form.append(name, value);
      }
    }
    const context = requestContext(req);
    res.set("Cache-Control", "private, no-store");
    let state: unknown;
    let destination: string | undefined;
    try { state = await requests.run(context, () => command(form)); }
    catch (error) {
      if (!(error instanceof Navigation)) throw error;
      if (error.status === 404) { res.sendStatus(404); return; }
      if (req.get("Accept") === "application/json") destination = error.location;
      else res.status(303).location(error.location!);
    }
    setResponseCookies(res, context.outgoing);
    res.json({ state: state ?? null, destination, revalidate: [...context.revalidate] });
  };
}
