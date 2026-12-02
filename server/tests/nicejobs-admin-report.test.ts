import { expect, it } from "vitest";
import { reportCsv } from "@client/lib/report-csv";
import { adminReportCsv, comparableRows, dashboardReportRows, previousReportPeriod, reportMoney } from "@server/services/nicejobs/admin-report";
import type { workforceCommandCenter } from "@server/services/nicejobs/command-center";

type Data = Awaited<ReturnType<typeof workforceCommandCenter.executiveOverview>>;
const day = "2026-12-01";
const data = { asOf: new Date(day), companyId: "company", divisionId: "career", opportunity: "JOB-001", metrics: [
  { key: "active", label: "Assignments", state: "AVAILABLE", value: 0 }, { label: "Private queue", state: "NOT_AUTHORIZED", value: null },
], incentiveTotals: null, outcomes: {
  analytics: { mission: null, eligibility: null, liability: null }, registration: null, admissionTrend: null, enquiryFunnel: null, comparison: [], approvedPayouts: null, activeParticipants: null,
  onboardingCompletions: null, enquiriesGenerated: null, eligible: null, pending: null,
  financeAttention: { incentives: 0, adjustments: null, settlements: null, payouts: null, exceptions: 2 },
  incentiveLiabilities: [{ currency: "INR", amountMinor: "900719925474099311" }, { currency: "KWD", amountMinor: "-351" }],
} } as unknown as Data;

it("keeps exact currency amounts and separates authorized zeroes from inaccessible queues", () => {
  const rows = dashboardReportRows(data);
  expect(rows.some(r => r.measure === "Private queue" || r.measure === "Adjustments awaiting action")).toBe(false);
  expect(rows.find(r => r.measure === "Earnings awaiting action")?.value).toBe(0);
  expect(rows.filter(r => r.measure === "Outstanding incentive liability").map(r => [r.value, r.unit])).toEqual([["9007199254740993.11", "INR"], ["-0.351", "KWD"]]);
  expect(reportMoney(456n, "JPY")).toEqual({ value: "456", unit: "JPY" });
  const csv = adminReportCsv(data, rows, { from: day, to: day }, data.opportunity);
  expect(csv[1].slice(0, 6)).toEqual(["company", "career", data.asOf.toISOString(), day, day, "JOB-001"]);
  expect(comparableRows(data, [])).toEqual([]);
});

it("compares adjacent equal-length periods across leap days and year boundaries", () => {
  expect(previousReportPeriod({ from: "2024-03-01", to: "2024-03-02" })).toEqual({from:"2024-02-28",to:"2024-02-29"});
  expect(previousReportPeriod({ from: "2027-01-01", to: "2027-01-01" })).toEqual({from:"2026-12-31",to:"2026-12-31"});
});

it("preserves CSV text, line breaks, signed numeric amounts and spreadsheet formula protection", () => {
  expect(reportCsv([['=SUM(1)', ' +hidden', 'A,"B"', 'two\nlines', '-0.351', 0]])).toBe('"\'=SUM(1)","\' +hidden","A,""B""","two\nlines","-0.351","0"\r\n');
});


it("compares period completions and closing balances without double-counting daily participants", () => {
  const buckets = [{ from: "2026-11-30", to: "2026-11-30", completions: 3, participants: 1 }, { from: day, to: day, completions: 1, participants: 1 }];
  const overview: Data = { ...data, outcomes: { ...data.outcomes, analytics: { ...data.outcomes.analytics, from: buckets[0].from, to: day,
    mission: { todayParticipants: 1, buckets }, liability: [{ currency: "INR", buckets: buckets.map((b, i) => ({ ...b, amountMinor: String(1200 - i * 100) })) }] } } };
  const rows = comparableRows(overview, []);
  expect(rows.map(r => [r.measure, r.value, r.unit])).toEqual([["Mission completions", 4, "count"], ["Closing incentive liability", "1100", "INR minor units"]]);
});
