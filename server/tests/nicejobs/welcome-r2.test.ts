import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterEach, expect, it, vi } from "vitest";
import { bundledAsset, bundledAudioId, bundledCoverId } from "@server/services/nicejobs/bundled-introductions";
import { r2ContentStorage, r2WelcomeStorage } from "@server/services/nicejobs/r2-storage";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function configureR2() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("R2_ACCOUNT_ID", "a".repeat(32));
  vi.stubEnv("R2_BUCKET", "tutorial-test");
  vi.stubEnv("R2_ACCESS_KEY_ID", "test-key");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "test-secret");
  vi.stubEnv("NICEJOBS_R2_LOCAL_ENDPOINT", undefined);
  vi.stubEnv("NICEJOBS_WELCOME_STORAGE", "r2");
}

it.each([
  { id: bundledAudioId("en", 2), name: "en-v2.mp3", mime: "audio/mpeg" },
  { id: bundledCoverId, name: "cover-v1.webp", mime: "image/webp" }
])("checks and reads the published welcome asset $name from R2", async ({ id, name, mime }) => {
  configureR2();
  const bytes = Buffer.from("welcome content from R2");
  const headers = {
    "content-length": String(bytes.length),
    "content-type": mime,
    "x-amz-meta-sha256": createHash("sha256").update(bytes).digest("hex")
  };
  const fetchObject = vi.fn(async (request: Request) =>
    new Response(request.method === "HEAD" ? null : bytes, { headers }));
  vi.stubGlobal("fetch", fetchObject);

  const asset = bundledAsset("en", id)!;
  expect(await asset.available()).toBe(true);
  const stored = await asset.read();
  expect(stored.file.mime).toBe(mime);
  expect(Buffer.from(stored.bytes)).toEqual(bytes);
  expect(fetchObject.mock.calls.map(([request]) => [request.method, new URL(request.url).pathname])).toEqual([
    ["HEAD", "/tutorial-test/welcome/" + name],
    ["GET", "/tutorial-test/welcome/" + name]
  ]);
});

it.each([
  { storage: undefined, offline: false, scenario: "the default development configuration" },
  { storage: "r2", offline: true, scenario: "local offline playback with R2 configured" }
])("reads the packaged audio for $scenario", async ({ storage, offline }) => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NICEJOBS_WELCOME_STORAGE", storage);
  const fetchObject = vi.fn();
  vi.stubGlobal("fetch", fetchObject);
  const asset = bundledAsset("en", bundledAudioId("en", 2), offline)!;
  expect(await asset.available()).toBe(true);
  const stored = await asset.read();
  const packaged = await readFile("assets/introductions/en.mp3");
  expect(Buffer.from(stored.bytes).equals(packaged)).toBe(true);
  expect(fetchObject).not.toHaveBeenCalled();
});

it("keeps private file IDs and welcome object names in separate namespaces", async () => {
  configureR2();
  const fetchObject = vi.fn();
  vi.stubGlobal("fetch", fetchObject);
  await expect(r2ContentStorage().read("welcome/en-v2.mp3")).rejects.toThrow();
  await expect(r2WelcomeStorage().read("67bf8ce6-a8b1-46bd-ad9b-7bd28601dc91")).rejects.toThrow();
  expect(fetchObject).not.toHaveBeenCalled();
});
