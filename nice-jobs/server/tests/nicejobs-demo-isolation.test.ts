import { reviewWorkspace, reviewAdmission } from "../../admin/review-workspace";
import { demoWorkspaceLabel } from "../services/demo/workspace-label";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as readMedia } from "../../client/src/app/sites/[site]/gateway/demo-media/[asset]/route";
import { scenarios, seedScenario } from "../../seed-data/nicejobs/scenarios";
import { allowDemo, demoCookie, demoEnabled, demoGateway } from "../services/demo/access";
import { changeDemoSession, createDemoSession, DemoConflict, demoServerDirectory,
  readDemoSession, seedDemoTemplates, withDemoDb } from "../services/demo/storage";

const testDirectory = fileURLToPath(new URL("../.local/", import.meta.url));
const month = "2027-03";
let project: string;

beforeEach(() => {
  mkdirSync(testDirectory, { recursive: true });
  project = mkdtempSync(join(testDirectory, "nicejobs-demo-test-"));
  // Storage discovers the server by this marker. The test owns the whole temporary project.
  const schema = join(project, "server/models/prisma");
  mkdirSync(schema, { recursive: true });
  writeFileSync(join(schema, "schema.prisma"), "");
  vi.spyOn(process, "cwd").mockReturnValue(project);
  vi.stubEnv("NICEJOBS_DEMO", "1");
  vi.stubEnv("NODE_ENV", "development");
  expect(demoServerDirectory()).toBe(join(project, "server"));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  if (project) rmSync(project, { recursive: true, force: true });
});

function media(host: string, id: string, asset = "welcome.mp4") {
  const request = new NextRequest(`http://${host}${demoGateway}/demo-media/${asset}`, {
    headers: { host, cookie: `${demoCookie}=${id}` }
  });
  return readMedia(request, { params: Promise.resolve({ site: "jobs", asset }) });
}

describe("local demo isolation", () => {
  it("accepts only opted-in development requests to a loopback host", () => {
    for (const host of ["localhost:3100", "127.0.0.1", "[::1]:3100"]) expect(allowDemo(host)).toBe(true);
    for (const host of [null, "nicejobs.online", "localhost.example.test", "192.168.0.7", "localhost@example.test"]) {
      expect(allowDemo(host)).toBe(false);
    }
    vi.stubEnv("NICEJOBS_DEMO", "0");
    expect(allowDemo("localhost")).toBe(false);
    vi.stubEnv("NICEJOBS_DEMO", "1");
    vi.stubEnv("NODE_ENV", "test");
    expect(allowDemo("localhost")).toBe(false);
  });

  it("denies production reads, writes, seeding and media even with the flag and a genuine session cookie", async () => {
    const id = createDemoSession("aira-one", month);
    const original = readDemoSession(id);
    expect(original?.revision).toBe(1);
    vi.stubEnv("NODE_ENV", "production");
    expect(demoEnabled()).toBe(false);
    expect(allowDemo("localhost")).toBe(false);
    expect(readDemoSession(id)).toBeNull();
    expect(() => createDemoSession("new", month)).toThrow(/disabled/);
    expect(() => changeDemoSession(id, 1, { scenario: "both-active", month })).toThrow(/disabled/);
    expect(() => seedDemoTemplates(month)).toThrow(/disabled/);
    for (const asset of ["welcome.mp4", "welcome.vtt"]) {
      const response = await media("localhost", id, asset);
      expect(response.status).toBe(404);
      expect(await response.text()).toBe("");
    }
    vi.stubEnv("NODE_ENV", "development");
    expect(readDemoSession(id)).toEqual(original);
  });

  it("serves demo media only to an existing local session", async () => {
    const id = createDemoSession("new", month);
    const directory = join(project, "seed-data/nicejobs/media");
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "welcome.vtt"), "WEBVTT\n");
    expect((await media("localhost", "0".repeat(64), "welcome.vtt")).status).toBe(404);
    expect((await media("nicejobs.online", id, "welcome.vtt")).status).toBe(404);
    expect((await media("localhost", id, "unknown")).status).toBe(404);
    const response = await media("localhost", id, "welcome.vtt");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.text()).toBe("WEBVTT\n");
  });

  it("isolates concurrent participants, rejects stale revisions and preserves edits when templates are reseeded", () => {
    const first = createDemoSession("aira-one", month);
    const second = createDemoSession("aira-one", month);
    const baseline = readDemoSession(second);
    expect(first).not.toBe(second);
    expect(readDemoSession(first)).toEqual(baseline);
    const edit = { command: { type: "set-target", target: 70000 } } as const;
    changeDemoSession(first, 1, edit);
    const updated = readDemoSession(first);
    expect(updated).toMatchObject({ revision: 2, state: { cycles: [{ month, target: 70000 }] } });
    expect(() => changeDemoSession(first, 1, { scenario: "new", month })).toThrow(DemoConflict);
    changeDemoSession(first, 2, edit);
    expect(readDemoSession(first)).toEqual(updated);
    expect(seedDemoTemplates(month)).toBe(scenarios.length);
    expect(seedDemoTemplates(month)).toBe(scenarios.length);
    expect(readDemoSession(first)).toEqual(updated);
    expect(readDemoSession(second)).toEqual(baseline);
    expect(readDemoSession(createDemoSession("aira-one", month))).toEqual(baseline);
  });

  it("switches only the selected session to a fresh copy of the requested scenario", () => {
    const first = createDemoSession("aira-one", month);
    const second = createDemoSession("aira-one", month);
    const baseline = readDemoSession(second);
    changeDemoSession(first, 1, { scenario: "both-active", month });
    expect(readDemoSession(first)).toEqual({ revision: 2, state: seedScenario("both-active", month) });
    changeDemoSession(first, 2, { scenario: "new-month", month });
    expect(readDemoSession(first)).toEqual({ revision: 3, state: seedScenario("new-month", month) });
    expect(readDemoSession(second)).toEqual(baseline);
  });

  it("rolls back failed scenario changes, including new templates written earlier in the transaction", () => {
    const id = createDemoSession("new", month);
    const original = readDemoSession(id);
    // A simulated write failure occurs after the missing scenario template has been inserted.
    withDemoDb(db => db.exec("CREATE TRIGGER fail_write BEFORE UPDATE ON sessions BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END;"));
    expect(() => changeDemoSession(id, 1, { scenario: "both-active", month })).toThrow(/simulated write failure/);
    expect(readDemoSession(id)).toEqual(original);
    withDemoDb(db => {
      expect(db.prepare("SELECT 1 FROM scenarios WHERE id='both-active' AND month=?").get(month)).toBeUndefined();
      db.exec("DROP TRIGGER fail_write");
    });
    changeDemoSession(id, 1, { scenario: "both-active", month });
    expect(readDemoSession(id)?.revision).toBe(2);
  });
});

it("isolates the local reviewer from participant identities and rejects stale decisions", () => {
  vi.stubEnv("NODE_ENV","development"); vi.stubEnv("NICEJOBS_DEMO","1");
  const id = createDemoSession("aira-one",month);
  const label = demoWorkspaceLabel(id);
  const queue = reviewWorkspace(label);
  expect(JSON.stringify(queue)).not.toContain(id);
  const pending = queue.admissions.find(row => row.status === "pending")!;
  reviewAdmission(label,queue.revision,pending.reference,"verify");
  expect(reviewWorkspace(label).admissions.find(row=>row.reference===pending.reference)?.status).toBe("verified");
  expect(()=>reviewAdmission(label,queue.revision,pending.reference,"reverse","Cancelled")).toThrow(DemoConflict);
  reviewAdmission(label,reviewWorkspace(label).revision,pending.reference,"reverse","Cancelled");
  expect(reviewWorkspace(label).admissions.find(row=>row.reference===pending.reference)?.status).toBe("reversed");
  expect(()=>reviewWorkspace(id)).toThrow(/workspace reference/);
  vi.stubEnv("NODE_ENV","production");
  expect(()=>reviewWorkspace(label)).toThrow(/disabled/);
});
