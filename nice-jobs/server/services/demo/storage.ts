import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DemoState, DemoCommand } from "@demo/engine";
import { applyCommand } from "@demo/engine";
import { scenarios, seedScenario, type ScenarioId } from "@demo/scenarios";
import { demoEnabled, validDemoId } from "./access";

export type DemoSnapshot = { state: DemoState; revision: number };
export class DemoConflict extends Error {}
type Row = { snapshot: string; revision: number };

function requireDevelopment() {
  if (!demoEnabled()) throw new Error("The local NICEJOBS demo is disabled.");
}

export function demoServerDirectory() {
  const cwd = process.cwd();
  const dir = [cwd, resolve(cwd, "server"), resolve(cwd, "../server")].find(path => existsSync(join(path, "models/prisma/schema.prisma")));
  if (!dir) throw new Error("Run the demo inside the NICEJOBS project.");
  return dir;
}

export function withDemoDb<T>(run: (db: DatabaseSync) => T) {
  requireDevelopment();
  const directory = join(demoServerDirectory(), ".local/nicejobs-demo");
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(join(directory, "rahul-v1.db"));
  try {
    db.exec(`PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS scenarios (id TEXT NOT NULL, month TEXT NOT NULL, snapshot TEXT NOT NULL, PRIMARY KEY(id,month));
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, snapshot TEXT NOT NULL);`);
    return run(db);
  } finally { db.close(); }
}

function template(db: DatabaseSync, scenario: ScenarioId, month: string) {
  const saved = db.prepare("SELECT snapshot FROM scenarios WHERE id=? AND month=?").get(scenario, month);
  if (saved && (JSON.parse(String(saved.snapshot)) as DemoState).cycles.every(cycle => cycle.policy)) return String(saved.snapshot);
  const json = JSON.stringify(seedScenario(scenario, month));
  db.prepare("INSERT INTO scenarios VALUES (?,?,?) ON CONFLICT(id,month) DO UPDATE SET snapshot=excluded.snapshot").run(scenario, month, json);
  return json;
}

export function seedDemoTemplates(month: string) {
  return withDemoDb(db => {
    db.exec("BEGIN IMMEDIATE");
    const insert = db.prepare("INSERT INTO scenarios VALUES (?,?,?) ON CONFLICT(id,month) DO UPDATE SET snapshot=excluded.snapshot");
    for (const { id } of scenarios) insert.run(id, month, JSON.stringify(seedScenario(id, month)));
    db.exec("COMMIT");
    return scenarios.length;
  });
}

export function createDemoSession(scenario: ScenarioId, month: string) {
  return withDemoDb(db => {
    const id = randomBytes(32).toString("hex");
    db.prepare("INSERT INTO sessions VALUES (?,1,?)").run(id, template(db, scenario, month));
    return id;
  });
}

export function readDemoSession(id: string | undefined): DemoSnapshot | null {
  if (!demoEnabled() || !validDemoId(id)) return null;
  return withDemoDb(db => {
    const row = db.prepare("SELECT snapshot,revision FROM sessions WHERE id=?").get(id) as Row | undefined;
    return row ? { state: JSON.parse(row.snapshot), revision: row.revision } : null;
  });
}

export function changeDemoSession(id: string, revision: number, change: { command: DemoCommand } | { scenario: ScenarioId; month: string }) {
  if (!validDemoId(id)) throw new DemoConflict();
  return withDemoDb(db => {
    db.exec("BEGIN IMMEDIATE");
    const row = db.prepare("SELECT snapshot,revision FROM sessions WHERE id=?").get(id) as Row | undefined;
    if (!row || row.revision !== revision) throw new DemoConflict();
    const result = "command" in change
      ? JSON.stringify(applyCommand(JSON.parse(row.snapshot), change.command))
      : template(db, change.scenario, change.month);
    if (result !== row.snapshot) db.prepare("UPDATE sessions SET revision=revision+1,snapshot=? WHERE id=?").run(result, id);
    db.exec("COMMIT");
  });
}
