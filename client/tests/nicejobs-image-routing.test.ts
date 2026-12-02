import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { proxy } from "../src/proxy";

afterEach(() => vi.unstubAllEnvs());

it("serves public photos to the image optimizer when it omits Host", () => {
  vi.stubEnv("NODE_ENV", "development");
  const request = new NextRequest("http://localhost/images/nicejobs-cinematic-hero.webp");
  expect(proxy(request).headers.get("x-middleware-next")).toBe("1");
});

it("still checks the portal host for private content and unrecognized hosts", () => {
  vi.stubEnv("NODE_ENV", "development");
  expect(proxy(new NextRequest("http://localhost/content/example")).status).toBe(404);
  const request = new NextRequest("http://other.invalid/images/nicejobs-cinematic-hero.webp", {
    headers: { host: "other.invalid" }
  });
  expect(proxy(request).status).toBe(404);
});
