import { mkdir, lstat, realpath, writeFile, readFile, unlink } from "node:fs/promises";
import { isAbsolute, resolve, relative, parse, sep } from "node:path";
import { z } from "zod";
import { MAX_CONTENT_BYTES } from "./content-limits";

import { ContentStorageUnavailable, r2ContentStorage } from "./r2-storage";
export { ContentStorageUnavailable } from "./r2-storage";
export function localContentStorage(directory: string) {
  async function root() {
    if (!directory || !isAbsolute(directory)) throw new ContentStorageUnavailable("Private content storage is not configured");
    const location = resolve(/* turbopackIgnore: true */ directory), workspace = resolve("..");
    const inside = (parent: string, child: string) => { const p = relative(parent, child); return !p || !p.startsWith(".." + sep) && p !== ".." && !isAbsolute(p); };
    if (location === parse(location).root || inside(workspace, location) && !inside(resolve(".private"), location)) throw new ContentStorageUnavailable("Storage must be outside public/application paths");
    await mkdir(location, { recursive: true, mode: 0o700 });
    const stat = await lstat(/* turbopackIgnore: true */ location);
    if (!stat.isDirectory() || stat.isSymbolicLink() || (await realpath(/* turbopackIgnore: true */ location)).toLowerCase() !== location.toLowerCase()) throw new ContentStorageUnavailable("Private storage path is invalid");
    return location;
  }
  async function path(id: string) { z.string().uuid().parse(id); return resolve(await root(), id + ".blob"); }
  async function storedFile(id: string) {
    const file = await path(id), stat = await lstat(/* turbopackIgnore: true */ file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_CONTENT_BYTES) throw new ContentStorageUnavailable("File unavailable");
    return { file, size: stat.size };
  }
  return {
    configured: !!directory && isAbsolute(directory),
    async write(id: string, bytes: Uint8Array) { await writeFile(await path(id), bytes, { flag: "wx", mode: 0o600 }); },
    async size(id: string) { return (await storedFile(id)).size; },
    async read(id: string) { return readFile(/* turbopackIgnore: true */ (await storedFile(id)).file); },
    // Used only to roll back a newly-created, randomly-keyed object, never a referenced historical file.
    async rollback(id: string) { const file = await path(id); const stat = await lstat(/* turbopackIgnore: true */ file); if (!stat.isFile() || stat.isSymbolicLink()) throw new ContentStorageUnavailable("Rollback path invalid"); await unlink(file); },
    async available() { await root(); return true; }
  };
}
export type ContentStorage = ReturnType<typeof localContentStorage> & Partial<Pick<ReturnType<typeof r2ContentStorage>, "serve" | "verify">>;

export function privateContentStorage(directory?: string): ContentStorage {
  if (directory !== undefined) return localContentStorage(directory);
  if (process.env.NODE_ENV === "production" || ["NICEJOBS_R2_LOCAL_ENDPOINT", "R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"].some(key => process.env[key])) {
    return r2ContentStorage();
  }
  return localContentStorage(process.env.NICEJOBS_CONTENT_DIR ?? resolve(".private/nicejobs-content"));
}
