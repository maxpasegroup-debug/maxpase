import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AdmissionQueue } from "@server/views/app/nicejobs/admission-queue";

vi.mock("@server/view-actions/ssr-function", () => ({ niceJobsAction: vi.fn() }));

type Page = ComponentProps<typeof AdmissionQueue>["page"];
const recordedAt = new Date("2026-12-01T00:00:00Z");
function queue(canVerify: boolean) {
  const row: Page["records"][number] = {
    id: "record-1", externalAdmissionId: "AD-001", externalApplicationId: "APP-01", enquiryId: null, divisionId: "division",
    opportunity: "Test opportunity", eventReference: "recording-event", evidenceReference: "intake-proof",
    verificationEvidenceReference: null, verifiedAt: null, recordedAt, status: "PENDING_VERIFICATION", canVerify,
    sourceEvents: [{ id: "event", eventType: "ADMISSION_APPROVED", status: "VERIFIED", receivedAt: recordedAt }], moreEvents: false,
  };
  const page: Page = { records: [row], companyId: "company", divisions: [], canFilterEnquiries: false, statusCounts: { PENDING_VERIFICATION: 1 }, nextCursor: null };
  return renderToStaticMarkup(createElement(AdmissionQueue, { realm: "jobs", base: "/admin", input: {}, page }));
}

it("shows the admission and event evidence with a decision form for an independent reviewer", () => {
  const html = queue(true);
  for (const item of ["AD-001", "Test opportunity", "recording-event", "intake-proof", "admission approved", "admission-decide", "Choose a decision", "Independent evidence reference"]) expect(html).toContain(item);
});

it("keeps evidence visible while withholding the decision form from an ineligible reviewer", () => {
  const html = queue(false);
  expect(html).toContain("intake-proof");
  expect(html).toContain("another authorized reviewer");
  expect(html).not.toContain("admission-decide");
});
