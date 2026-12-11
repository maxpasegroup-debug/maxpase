import { expect, it, vi } from "vitest";
import { dailyAvailabilityLabel, hoursFromMinutes, minutesFromHours } from "@client/lib/daily-availability";

// Next supplies a browser-side action reference in place of the action module.
vi.mock("@server/view-actions/ssr-function", () => ({ saveAboutYou: vi.fn() }));
vi.mock("@server/models/db", () => { throw new Error("The database client cannot run in a browser"); });

it("loads the signed-in profile form without initializing a database client", async () => {
  const { AboutYouForm } = await import("../src/app/app/nicejobs/about-you-form");
  expect(typeof AboutYouForm).toBe("function");
});

it("keeps the same availability when an applicant reopens a draft in hours", () => {
  expect(hoursFromMinutes("")).toBe("");
  expect(minutesFromHours("")).toBe("");
  expect(minutesFromHours("1.5")).toBe("90");
  expect(dailyAvailabilityLabel(90)).toBe("1.5 hours per day");
  expect(dailyAvailabilityLabel(60)).toBe("1 hour per day");
  for (let minutes = 5; minutes <= 720; minutes++) {
    expect(minutesFromHours(hoursFromMinutes(minutes))).toBe(String(minutes));
  }
});
