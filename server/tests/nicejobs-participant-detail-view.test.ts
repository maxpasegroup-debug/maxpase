import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { RegisteredParticipantDetail } from "@server/views/app/nicejobs/registered-participant-detail";

vi.mock("@server/view-actions/ssr-function", () => ({ updateAccountLifecycle: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

type Data = ComponentProps<typeof RegisteredParticipantDetail>["data"];
const base: Data = {
  participant: { id: "account", personId: "person", niceJobsId: null, name: "Example Participant", registeredAt: "2026-12-01T00:00:00Z" },
  account: null, consent: { noticeVersion: null, acceptance: null }, canManageAccount: false, history: null,
  aboutYou: null, profileComplete: null, enrollments: null, assignments: null, moreEnrollments: false, moreAssignments: false,
};
const account: NonNullable<Data["account"]> = {
  email: "work@example.invalid", jobsPhone: null, status: "ACTIVE", updatedAt: new Date("2026-12-02T00:00:00Z"),
  emailVerifiedAt: new Date("2026-12-01T00:00:00Z"), jobsPhoneVerifiedAt: null,
};
function render(data: Partial<Data>) {
  return renderToStaticMarkup(createElement(RegisteredParticipantDetail, { data: { ...base, ...data }, realm: "jobs",
    href: view => "/admin?view=" + view, backHref: "/admin?setup=incomplete", incompleteDirectory: true,
    historyHref: after => "/admin?historyAfter=" + after }));
}

it("keeps role-restricted sections out of the record and preserves the filtered return link", () => {
  const html = render({});
  expect(html).toContain("Registration consent");
  expect(html).toContain("Participant ID pending");
  expect(html).toContain('href="/admin?setup=incomplete"');
  expect(html).not.toMatch(/Contact details|Account access|Onboarding|Opportunity assignments|Policy versions/);
});

it("shows verified contacts and empty activity without granting management actions", () => {
  const html = render({ account, history: { events: [], next: "older" }, enrollments: [], profileComplete: true, assignments: [] });
  for (const content of [account.email, "Verified", "Participant PIN recovery", "No assignments recorded.", "No opportunity onboarding has started.", 'href="/admin?historyAfter=older"']) {
    expect(html).toContain(content);
  }
  expect(html).not.toMatch(/Deactivate account|Delete account/);
});

it("keeps closed-account identifiers and PIN recovery out of the contact card", () => {
  const html = render({ account: { ...account, status: "ARCHIVED" }, canManageAccount: true, history: { events: [], next: null } });
  expect(html).toContain("Account closed");
  expect(html).not.toContain(account.email);
  expect(html).not.toMatch(/Participant PIN recovery|Deactivate account|Delete account/);
});
