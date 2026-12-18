import { startPracticeUploadCleanup } from "@server/services/nicejobs/practice-upload-cleanup";
import { startJobMatching } from "@server/services/nicejobs/automatic-offers";
import { startRegistrationApprovals } from "@server/services/nicejobs/registration-approval";
import { startRegistrationMail } from "@server/services/nicejobs/registration-email";
import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import next from "next";

async function main() {
  const { values } = parseArgs({ options: {
    dev: { type: "boolean", default: false }, hostname: { type: "string", short: "H" }, port: { type: "string", short: "p" }
  } });
  const port = Number(values.port ?? process.env.PORT ?? (values.dev ? 3002 : 3001));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid port");
  const hostname = values.hostname ?? (values.dev ? "127.0.0.1" : "0.0.0.0");
  const internal = hostname === "0.0.0.0" ? "127.0.0.1" : hostname === "::" ? "[::1]" : hostname.includes(":") ? "[" + hostname + "]" : hostname;
  process.env.NICEJOBS_INTERNAL_ORIGIN = `http://${internal}:${port}`;
  // Next resolves Server Action redirects on this HTTP listener, behind the public HTTPS proxy.
  process.env.__NEXT_PRIVATE_ORIGIN = process.env.NICEJOBS_INTERNAL_ORIGIN;
  let handler: RequestListener = (_req, res) => {
    res.writeHead(503, { "Retry-After": "1", "Cache-Control": "no-store" }).end("Nice Jobs is starting");
  };
  const httpServer = createServer((req, res) => handler(req, res));
  // Reserve the port before Next opens its development build directory.
  httpServer.listen(port, hostname);
  await once(httpServer, "listening");
  if (values.dev) process.env.PORT = String(port);
  const renderer = next({ dir: resolve("../client"), dev: values.dev, hostname, port, httpServer });
  try {
    await renderer.prepare();
    const { createApp } = await import("./app");
    const { routeView } = await import("./http/view-middleware");
    startRegistrationMail();
    startPracticeUploadCleanup();
    startRegistrationApprovals();
    if (!values.dev) startJobMatching();
    const app = createApp();
    const render = renderer.getRequestHandler();
    app.use(routeView, (req, res) => render(req, res));
    handler = app;
  } catch (error) {
    httpServer.close();
    await renderer.close();
    throw error;
  }
  console.log(`Nice Jobs listening at http://${hostname}:${port}`);
  const shutdown = () => { httpServer.close(() => { void renderer.close().finally(() => process.exit(0)); }); };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
