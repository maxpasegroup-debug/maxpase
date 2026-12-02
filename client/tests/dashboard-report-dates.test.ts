import { expect, it } from "vitest";
import { reportDate, trendRangeLabel } from "@client/app/app/nicejobs/trend-range-label";

it("keeps the chart's server and browser date text stable for a single day and across calendar boundaries", () => {
  expect(trendRangeLabel("2024-02-29", "2024-02-29")).toBe("29 Feb 2024");
  expect(trendRangeLabel("2026-12-01", "2026-12-02")).toBe("1 – 2 Dec 2026");
  expect(trendRangeLabel("2026-11-26", "2026-12-02")).toBe("26 Nov – 2 Dec 2026");
  expect(trendRangeLabel("2025-12-29", "2026-01-03")).toBe("29 Dec 2025 – 3 Jan 2026");
  expect(reportDate("2026-09-04", "short")).toBe("4 Sept");
  expect(reportDate("2026-09-04", "long")).toBe("4 September 2026");
  expect(reportDate("2026-09-04", "month")).toBe("September 2026");
});
