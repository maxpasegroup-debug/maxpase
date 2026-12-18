import type { RequestHandler } from "express";
import { Readable, Writable } from "node:stream";
import { requestContext, setResponseCookies } from "./request";
import { Navigation, requests } from "./context";

// Keep uploads and signed webhook payloads as byte streams. Each controller
// applies its own authentication, byte limit, signature and range handling.
export function webController<P extends Record<string, string>>(
  handle: (request: Request, context: { params: Promise<P> }) => Response | Promise<Response>,
  fixedParams: Partial<P> = {}
): RequestHandler {
  return async (req, res) => {
    const context = requestContext(req);
    const options: RequestInit & { duplex?: "half" } = { method: req.method, headers: context.requestHeaders };
    if (req.method === "GET") {
      // Let long-running reads (including document conversion) stop on disconnect.
      const controller = new AbortController();
      options.signal = controller.signal;
      res.once("close", () => { if (!res.writableEnded) controller.abort(); });
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      // Next middleware can replay a request with duplex stream state. Only
      // consume its readable side so request.json() receives EOF on keep-alive connections.
      options.body = Readable.toWeb(Readable.from(req, { objectMode: false })) as ReadableStream<Uint8Array>;
      options.duplex = "half";
    }
    const request = new Request(new URL(req.originalUrl, "http://" + req.get("host")), options);
    try {
      const response = await requests.run(context, () => handle(request, { params: Promise.resolve({ ...req.params, ...fixedParams } as P) }));
      if (request.signal.aborted) { await response.body?.cancel(); return; }
      res.status(response.status);
      response.headers.forEach((value, key) => { if (key !== "set-cookie") res.set(key, value); });
      setResponseCookies(res, response.headers);
      setResponseCookies(res, context.outgoing);
      if (!response.body || req.method === "HEAD") { res.end(); return; }
      await response.body.pipeTo(Writable.toWeb(res) as WritableStream<Uint8Array>);
    } catch (error) {
      if (!(error instanceof Navigation)) throw error;
      if (error.location) res.location(error.location);
      res.sendStatus(error.status);
    }
  };
}
