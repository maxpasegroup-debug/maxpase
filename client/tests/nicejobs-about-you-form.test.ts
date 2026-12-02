import { expect, it, vi } from "vitest";

// Next supplies a browser-side action reference in place of the action module.
vi.mock("@server/view-actions/ssr-function", () => ({ saveAboutYou: vi.fn() }));
vi.mock("@server/models/db", () => { throw new Error("The database client cannot run in a browser"); });

it("loads the signed-in profile form without initializing a database client", async () => {
  const { AboutYouForm } = await import("../src/app/app/nicejobs/about-you-form");
  expect(typeof AboutYouForm).toBe("function");
});
