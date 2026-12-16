import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { OverviewProfile } from "@server/views/app/nicejobs/overview-profile";
import type { OverviewPageProps } from "@server/views/app/nicejobs/overview-types";

vi.mock("server-only", () => ({}));
const redirect = vi.hoisted(() => vi.fn((href: string): never => { throw new Error(href); }));
vi.mock("next/navigation", () => ({ redirect, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@server/view-actions/ssr-function", () => ({ saveParticipantAccount: vi.fn(), saveAboutYou: vi.fn() }));
const readSituation = vi.hoisted(() => vi.fn(async (): Promise<"STUDENT" | null> => "STUDENT"));
vi.mock(import("@server/services/nicejobs/candidate-about-you"), async importOriginal => {
  const service = await importOriginal();
  return { ...service, candidateAboutYou: { ...service.candidateAboutYou, read: readSituation } };
});
vi.mock("@server/views/app/nicejobs/monthly-target-profile", () => ({ MonthlyTargetProfile: () => "Monthly target details" }));
vi.mock("@server/services/nicejobs/public-catalog", () => ({ readPublicIntroCatalog: async () => ({
  items: [{ languageName: "English", languageCode: "en" }],
}) }));

function profileProps(section?: string) {
  return { base: "/sites/jobs/gateway", userId: "participant", realm: "jobs", query: { section }, worker: false,
    context: { account: { name: "Participant", email: "participant@example.invalid", timezone: "UTC", introductionLanguage: "en", journey: {} },
      navigation: { status: "AVAILABLE" } },
  } as unknown as OverviewPageProps;
}

async function profile(section?: string, applicant: OverviewPageProps["context"]["account"]["journey"]["applicant"] = null) {
  const props = profileProps(section);
  props.context.account.journey.applicant = applicant;
  const stream = await renderToReadableStream(createElement(OverviewProfile, props));
  await stream.allReady;
  return new Response(stream).text();
}

it("renders only the selected profile panel, with About you as the fallback", async () => {
  for (const section of [undefined, "unrecognized"]) {
    const html = await profile(section);
    expect(html).toContain('id="about-you-profile-title"');
    expect(html).not.toMatch(/current situation/i);
    expect(html).not.toContain("Monthly target details");
    expect(html).not.toContain('name="currentPin"');
  }
  const target = await profile("target");
  expect(target).toContain("Monthly target details");
  expect(target).not.toContain('aria-label="Edit current situation"');
  expect(target.match(/aria-current="page"/g)).toHaveLength(1);
  const security = await profile("security");
  expect(security).toContain('name="currentPin"');
  expect(security).not.toContain("Monthly target details");
  expect(security).not.toContain('name="timezone"');
});

const applicant = { age: 24, education: "Graduate", location: "Test city", minutes: 90, experience: "Tutoring", consent: "accepted" } as const;

it("shows only saved facts on About you and puts editing in Personal details", async () => {
  readSituation.mockClear();
  const html = await profile("about", applicant);
  const facts = html.match(/<dl[^>]+aria-label="Profile overview"[^>]*>([\s\S]*?)<\/dl>/)?.[1];
  for (const value of ["24", "Graduate", "Test city", "1.5 hours per day", "Tutoring"])
    expect(facts).toContain("<dd>" + value + "</dd>");
  expect(html).not.toMatch(/current situation|signup\/about-you/i);
  expect(readSituation).not.toHaveBeenCalled();
  const personal = await profile("edit", applicant);
  expect(personal).toContain("<p>Student</p>");
  expect(personal).toContain('aria-label="Edit current situation"');
  expect(personal).toContain('href="/sites/jobs/signup/about-you"');
  expect(personal).toContain("Edit application details");
});

it("keeps the overview read-only for empty profiles and isolates situation errors in Personal details", async () => {
  const empty = await profile("about");
  expect(empty).toContain("You haven’t added your application details yet.");
  expect(empty).not.toMatch(/current situation|signup\/about-you/i);
  expect(empty).not.toContain('aria-label="Profile overview"');
  readSituation.mockResolvedValueOnce(null);
  const edit = await profile("edit");
  expect(edit).toContain("Add current situation");
  expect(edit).toContain("Add application details");
  readSituation.mockRejectedValueOnce(new Error("unavailable"));
  const partial = await profile("edit", applicant);
  expect(partial).toContain("Your current situation could not be loaded");
  expect(partial).toContain('name="timezone"');
  expect(partial).not.toContain("Edit current situation");
});

it("lists only participant settings and keeps old workspace shortcuts working", async () => {
  const html = await profile();
  const menu = html.match(/<nav aria-label="Profile navigation"[\s\S]*?<\/nav>/)?.[0];
  expect(menu?.match(/href="[^"]+"/g)).toEqual(["about", "edit", "target", "language", "security", "payout"]
    .map(section => 'href="/sites/jobs/gateway?view=worker-profile&amp;section=' + section + '"'));
  expect(html).not.toContain("Sign out");
  for (const [section, view] of [["activity", "my-applications"], ["journey", "journey-map"]]) {
    expect(() => OverviewProfile(profileProps(section))).toThrow("/sites/jobs/gateway?view=" + view);
  }
});

it("keeps personal details and recording language in separate forms", async () => {
  const edit = await profile("edit");
  expect(edit).toContain('name="timezone"');
  expect(edit).not.toContain('name="language"');
  const language = await profile("language");
  expect(language).toContain("Introduction recording language");
  expect(language).not.toContain('name="timezone"');
  expect(language).not.toContain('name="name"');
});
