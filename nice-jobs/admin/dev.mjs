import { spawn } from "node:child_process";
import console from "node:console";
import { randomBytes } from "node:crypto";
import process from "node:process";
import { URL, fileURLToPath } from "node:url";

const port = process.env.PORT || "3100";
if (process.env.NODE_ENV === "production") throw new Error("Run the participant demo from a development environment.");
if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error("Invalid demo port");
const server = fileURLToPath(new URL("../server/", import.meta.url));
console.log(`Open http://127.0.0.1:${port}/sites/jobs/gateway?demo=rahul`);
// Use the existing client with process-local configuration. The demo has no operational database listener.
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "../client", "-p", port, "-H", "127.0.0.1"], {
  cwd: server, stdio: "inherit", env: { ...process.env, NODE_ENV: "development", PORT: port, NICEJOBS_DEMO: "1", NEXT_TELEMETRY_DISABLED: "1",
    NICEJOBS_POSTGRES_URL: "postgresql://127.0.0.1:1/nicejobs_demo_disconnected", DATABASE_URL: "postgresql://127.0.0.1:1/nicejobs_demo_disconnected", AUTH_SECRET: randomBytes(32).toString("hex"),
    NICEJOBS_INTERNAL_ORIGIN: "http://127.0.0.1:" + port }
});
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", code => { process.exitCode = code ?? 0; });
