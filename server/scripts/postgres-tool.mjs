import process from "node:process";
import { spawnSync } from "node:child_process";

const url = process.env.NICEJOBS_POSTGRES_URL ?? process.env.DATABASE_URL;
if (!/^postgres(?:ql)?:\/\//.test(url ?? "")) throw new Error("Set a PostgreSQL DATABASE_URL or NICEJOBS_POSTGRES_URL");
const action = process.argv[2];
if (!["deploy", "validate"].includes(action)) throw new Error("Expected deploy or validate");
const args = action === "deploy" ? ["migrate", "deploy"] : ["validate"];
const result = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", ...args, "--schema", "models/prisma/schema.prisma"], {
  env: { ...process.env, DATABASE_URL: url }, stdio: "inherit",
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
