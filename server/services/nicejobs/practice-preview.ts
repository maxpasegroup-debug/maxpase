import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Writable } from "node:stream";
import { RateLimitError } from "@server/services/security/rate-limit";
import { officeDocumentTypes } from "./advisor-lesson";
import { NiceJobsError } from "./input";
import type { r2ContentStorage } from "./r2-storage";

type DocumentFile = { id: string; mime: string; bytes: number; digest: string };
type Storage = Pick<ReturnType<typeof r2ContentStorage>, "serve" | "verify">;
const extensions = new Map<string, string>(Object.entries(officeDocumentTypes).map(([ext, type]) => [type, ext]));
extensions.set("application/pdf", ".pdf");
const png = Buffer.from("89504e470d0a1a0a", "hex");

// Idle converted documents stay private for quick page turns. Authorization is
// repeated by the content handler before every lookup, even on a cache hit.
const idle = new Map<string, { directory: string; timer: NodeJS.Timeout }>();
const inUse = new Set<string>();
const discard = (directory: string) => rm(directory, { force: true, recursive: true, maxRetries: 3 });

function take(key: string) {
  const entry = idle.get(key);
  if (!entry) return;
  clearTimeout(entry.timer);
  idle.delete(key);
  return entry.directory;
}

function expire(key: string) {
  const directory = take(key);
  if (directory) void discard(directory).catch(() => console.error("Could not clean up a private preview."));
}

function keep(key: string, directory: string) {
  if (idle.size >= 4) expire(idle.keys().next().value!);
  const timer = setTimeout(() => expire(key), 120_000);
  timer.unref();
  idle.set(key, { directory, timer });
}

function render(directory: string, source: string, page: number, signal: AbortSignal) {
  const worker = ["scripts", "server/scripts", "../server/scripts"]
    .map(path => resolve(path, "render-practice-page.py")).find(path => existsSync(path));
  if (!worker) throw new Error("Preview worker unavailable");
  signal.throwIfAborted();
  return new Promise<Buffer>((resolvePage, reject) => {
    // Start a separate process group so cancellation stops converters as well.
    const child = spawn("/usr/bin/python3", ["-IS", worker, source, String(page)], {
      cwd: directory, detached: true, stdio: ["ignore", "pipe", "ignore"],
      env: { NODE_ENV: process.env.NODE_ENV, PATH: "/usr/bin:/bin", HOME: directory, TMPDIR: directory, OSL_SOCKET_PATH: directory,
        LANG: "C.UTF-8", SAL_USE_VCLPLUGIN: "svp" },
    });
    const chunks: Buffer[] = [];
    let length = 0;
    const cancel = () => {
      if (child.pid) {
        try { process.kill(-child.pid, "SIGKILL"); } catch { /* Already exited. */ }
      }
    };
    const timeout = setTimeout(cancel, 40_000);
    signal.addEventListener("abort", cancel, { once: true });
    child.stdout.on("data", (chunk: Buffer) => {
      length += chunk.length;
      if (length > 16 * 1024 ** 2) cancel();
      else chunks.push(chunk);
    });
    child.once("error", reject);
    child.once("close", code => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      if (code !== 0 || signal.aborted) reject(new Error("Page rendering failed"));
      else resolvePage(Buffer.concat(chunks));
    });
  });
}

export async function practicePreview(file: DocumentFile, storage: Storage, page: number, signal: AbortSignal) {
  const extension = extensions.get(file.mime);
  if (!extension || !Number.isSafeInteger(page) || page < 1) throw new NiceJobsError("Select a valid document page.");
  const key = file.id + "/" + file.digest;
  if (inUse.size >= 2 || inUse.has(key)) throw new RateLimitError();
  inUse.add(key);
  let directory = take(key);
  try {
    const source = "submission" + extension;
    if (directory) {
      await storage.verify(file);
    } else {
      directory = await mkdtemp(join(tmpdir(), "nj-preview-"));
      const original = await storage.serve(file, new Headers(), null);
      if (!original.ok || !original.body) throw new Error("Cannot read submission");
      const hash = createHash("sha256");
      const output = createWriteStream(join(directory, source), { mode: 0o600, flags: "wx" });
      await original.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          hash.update(chunk);
          controller.enqueue(chunk);
        },
      })).pipeTo(Writable.toWeb(output), { signal });
      if (hash.digest("hex") !== file.digest) throw new Error("Invalid document digest");
    }
    const output = await render(directory, source, page, signal);
    const start = output.indexOf(10) + 1;
    const pages = Number(output.toString("ascii", 0, start));
    if (start < 2 || !Number.isSafeInteger(pages) || pages < page || !output.subarray(start, start + png.length).equals(png)) {
      throw new Error("Invalid rendered page");
    }
    if (pages > 1) {
      keep(key, directory);
      directory = undefined;
    }
    return new Response(new Uint8Array(output.subarray(start)), { headers: {
      "Content-Type": "image/png", "Content-Disposition": "inline", "X-Preview-Pages": String(pages),
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'", "Cross-Origin-Resource-Policy": "same-origin",
    } });
  } finally {
    inUse.delete(key);
    if (directory) await discard(directory);
  }
}
