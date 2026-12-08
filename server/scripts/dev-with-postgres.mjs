import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { parseEnv } from "node:util";

// Leave the application's .env loading and nodemon's reload behavior intact.
const settings = { ...(existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {}), ...process.env };
const configured = settings.NICEJOBS_POSTGRES_URL ?? settings.DATABASE_URL;
const target = configured ? URL.parse(configured) : null;
const port = settings.NICEJOBS_PG_PORT || "55433";
const managed = !configured || (target && ["postgres:", "postgresql:"].includes(target.protocol)
  && ["127.0.0.1", "localhost"].includes(target.hostname) && (target.port || "5432") === port
  && !["host", "hostaddr", "port", "service"].some(key => target.searchParams.has(key)));

if (managed && settings.NICEJOBS_DEMO !== "1") {
  const root = settings.NICEJOBS_PG_ROOT || join(process.cwd(), ".local", "postgres");
  const start = spawnSync("sh", ["scripts/start-local-postgres.sh"], {
    env: { ...process.env, NICEJOBS_PG_ROOT: root, NICEJOBS_PG_PORT: port, NICEJOBS_PG_BIN: settings.NICEJOBS_PG_BIN },
    stdio: "inherit",
  });
  if (start.error) throw start.error;
  if (start.status !== 0) process.exit(start.status ?? 1);

  const file = join(root, "connection.env");
  const generated = new URL(parseEnv(readFileSync(file, "utf8")).NICEJOBS_POSTGRES_URL);
  const database = target ?? generated;
  if (!configured || target?.password === "replace-with-private-password") {
    database.password = generated.password;
    process.env.NICEJOBS_POSTGRES_URL = database.href;
  }

  // Keep the managed development schema current before either dev server accepts requests.
  if (database.pathname === generated.pathname && database.username === generated.username
      && (database.searchParams.get("schema") ?? "public") === "public") {
    const migrate = spawnSync(process.execPath, ["scripts/postgres-tool.mjs", "deploy"], {
      env: { ...settings, NICEJOBS_POSTGRES_URL: database.href }, stdio: "inherit",
    });
    if (migrate.error) throw migrate.error;
    if (migrate.status !== 0) process.exit(migrate.status ?? 1);
  }
}

const app = spawn(process.execPath, process.argv.slice(2), { stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => app.kill(signal));
app.on("exit", (code, signal) => { process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1); });
