import { describe, expect, it } from "vitest";
import { monthSchedule } from "../services/nicejobs/monthly-activity-plans";

const template = { id: "activity", revision: 0, title: "Review progress", description: "", frequency: "DAILY" as const, weekday: null, evidenceRequired: false };
describe("calendar-month activities", () => {
  it("includes leap day and clips the schedule to the start of the plan", () => {
    expect(monthSchedule("2024-02", "2024-02-28", [template]).map(row => row.date)).toEqual(["2024-02-28", "2024-02-29"]);
    expect(monthSchedule("2023-02", "2023-03-01", [template])).toEqual([]);
  });
  it("matches the weekly UTC weekday and the assignment end instant across a year boundary", () => {
    const weekly = { ...template, frequency: "WEEKLY" as const, weekday: 1 };
    expect(monthSchedule("2024-12", "2024-12-01", [weekly], new Date("2024-12-30T10:00:00Z")).map(row => row.date))
      .toEqual(["2024-12-02", "2024-12-09", "2024-12-16", "2024-12-23"]);
    expect(monthSchedule("2024-12", "2024-12-30", [weekly], new Date("2025-01-01T00:00:00Z")).map(row => row.date)).toEqual(["2024-12-30"]);
  });
});
