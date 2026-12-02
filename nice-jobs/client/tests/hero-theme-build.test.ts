import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";
import { expect, it } from "vitest";

it("builds the shared HeroUI theme and component utilities from the client stylesheet", async () => {
  const stylesheet = new URL("../src/app/hero-ui.css", import.meta.url);
  const client = createRequire(stylesheet);
  const server = createRequire(new URL("../../server/package.json", import.meta.url));
  for (const dependency of ["react", "@heroui/theme", "@tailwindcss/postcss"]) {
    expect(client.resolve(dependency)).toBe(server.resolve(dependency));
  }

  const css = await readFile(stylesheet, "utf8");
  const result = await postcss([tailwind()]).process(css, { from: fileURLToPath(stylesheet) });
  expect(result.css).toContain("--heroui-primary:");
  expect(result.css).toContain(".tap-highlight-transparent");
});
