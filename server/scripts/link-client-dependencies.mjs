import { lstat, mkdir, mkdtemp, readdir, realpath, rename, symlink, unlink } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { platform, stdout } from "node:process";
import { fileURLToPath, URL } from "node:url";

// Resolve shared packages through the parent directory, outside client npm's install target.
const modules = fileURLToPath(new URL("../node_modules", import.meta.url));
const junction = platform === "win32";
for (const path of ["../../node_modules", "../../admin/node_modules"]) {
  const link = fileURLToPath(new URL(path, import.meta.url));
  const target = junction ? modules : relative(dirname(link), modules);
  try {
    await symlink(target, link, junction ? "junction" : "dir");
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    if (await realpath(link) !== await realpath(modules)) {
      throw new Error(link + " already exists and points to a different installation.");
    }
  }
}

// Migrate the old direct link or preserve a client-only install that shadows shared packages.
const clientModules = fileURLToPath(new URL("../../client/node_modules", import.meta.url));
const existing = await lstat(clientModules).catch(error => {
  if (error.code !== "ENOENT") throw error;
});
if (existing?.isSymbolicLink() && await realpath(clientModules) === await realpath(modules)) {
  await unlink(clientModules);
} else if (existing && (existing.isSymbolicLink() || (await readdir(clientModules)).some(name => !name.startsWith(".")))) {
  const local = fileURLToPath(new URL("../.local", import.meta.url));
  await mkdir(local, { recursive: true });
  const backup = await mkdtemp(join(local, "previous-client-install-"));
  await rename(clientModules, join(backup, "node_modules"));
  stdout.write("Preserved the previous client dependency installation in " + backup + "\n");
}
