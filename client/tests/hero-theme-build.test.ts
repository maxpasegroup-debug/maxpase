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
  expect(result.css).toContain(".text-primary-foreground");
  const colors = new Map<string, string>();
  result.root.walkRules(rule => {
    if ([".text-primary", ".text-secondary", ".text-primary-foreground"].includes(rule.selector)) {
      rule.walkDecls("color", declaration => { colors.set(rule.selector, declaration.value); });
    }
  });
  expect(colors.get(".text-primary")).toBe("var(--nj-primary)");
  expect(colors.get(".text-secondary")).toBe("var(--nj-secondary-ink)");
  expect(colors.get(".text-primary-foreground")).toContain("--heroui-primary-foreground");
});

it("keeps the anchor color reset below link-button color utilities", async () => {
  const globals = await readFile(new URL("../src/app/globals.css", import.meta.url), "utf8");
  postcss.parse(globals).walkRules(/^(a|\.nj-dashboard a)$/, rule => {
    rule.walkDecls("color", declaration => {
      expect(declaration.important).toBeFalsy();
      expect(rule.parent).toMatchObject({ type: "atrule", name: "layer", params: "base" });
    });
  });
});
