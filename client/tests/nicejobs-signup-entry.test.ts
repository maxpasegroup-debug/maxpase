import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import Signup from "@server/views/sites/[site]/signup/page";
import SetupPin from "@server/views/sites/[site]/signup/setup-pin/page";
import WelcomeTutorial from "@server/views/sites/[site]/signup/introduction/page";
import RegistrationComplete from "@server/views/sites/[site]/signup/complete/page";
import Landing from "@server/views/sites/[site]/page";
import { Introduction } from "@client/app/sites/jobs-ui/start-now";
import { StartNow } from "@client/app/sites/jobs-ui/account-drawer";
import { ApplicantPhoneSignupForm } from "@client/app/sites/[site]/signup/phone-form";
import { SetupPinForm } from "@client/app/sites/[site]/signup/setup-pin/setup-pin-form";

const { progress, session, candidate, proof } = vi.hoisted(() => ({ progress: vi.fn(), session: vi.fn(), candidate: vi.fn(), proof: vi.fn() }));
const paths = { home: "/sites/jobs", login: "/sites/jobs/login", signup: "/sites/jobs/signup", gateway: "/sites/jobs/gateway" };
vi.mock("@server/services/portals/request", () => ({ requestPortal: async () => ({ site: { id: "jobs" }, paths }) }));
vi.mock("@server/services/portals/session", () => ({ getRegistrationIdentity: async () => ({ session: await session() }) }));
vi.mock("@server/models/db", () => ({ prisma: { user: { findUnique: candidate }, niceJobsRegistration: { findUnique: progress } } }));
vi.mock("@server/services/auth/jobs-intro-proof", () => ({ hasJobsIntroCompletion: proof }));
vi.mock(import("@server/services/nicejobs/registration"), async original => ({ ...await original(), registrationService: { ...((await original()).registrationService), read: progress } }));
vi.mock("@server/view-actions/ssr-function", () => ({ submitEmailVerification: vi.fn(), submitPinLogin: vi.fn(), submitPinRegistration: vi.fn(), finishRegistration: vi.fn(), acknowledgeWelcomeIntroduction: vi.fn(), introductionCatalog: vi.fn(), jobsPhoneSignupAction: vi.fn(), startIntroduction: vi.fn(), updateIntroduction: vi.fn(), updateRegistration: vi.fn() }));
const params = Promise.resolve({ site: "jobs" });
const route = (intro?: string) => ({ params, searchParams: Promise.resolve({ intro }) });
const redirectedTo = (path: string) => ({ digest: expect.stringContaining(";" + path + ";") });

describe("registration and welcome introduction", () => {
  afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

  it.each([
    ["development", "true", true], ["development", "false", false], ["production", "true", false],
  ] as const)("opens registration after verified playback in %s with the OTP test flag set to %s", async (mode, flag, expected) => {
    vi.stubEnv("NODE_ENV", mode);
    vi.stubEnv("NICEJOBS_DEV_SKIP_EMAIL_OTP", flag);
    await expect(Signup(route("1"))).rejects.toMatchObject(redirectedTo(paths.signup + "/introduction"));
    proof.mockResolvedValue(true);
    for (const query of [route(), route("1")]) {
      const page = await Signup(query);
      expect(page.props.children.type).toBe(ApplicantPhoneSignupForm);
      expect(page.props.children.props.localPinSignup).toBe(expected);
      expect(renderToString(page)).toContain('name="displayName"');
    }
    expect(progress).not.toHaveBeenCalled();
  });

  it("sends Start Now and bookmarked landing introductions to registration", async () => {
    expect(renderToString(createElement(StartNow, { signup: paths.signup }))).toContain('href="/sites/jobs/signup"');
    await expect(Landing(route("1"))).rejects.toMatchObject(redirectedTo(paths.signup));
  });

  it("opens the saved step directly when a participant revisits signup", async () => {
    session.mockResolvedValue({ userId: "applicant", needsJobsPinActivation: true });
    await expect(Signup(route())).rejects.toMatchObject(redirectedTo(paths.signup + "/setup-pin"));
    session.mockResolvedValue({ userId: "applicant" });
    progress.mockResolvedValue({ status: "APPROVED", emailSentAt: null, emailProviderId: null });
    await expect(Signup(route())).rejects.toMatchObject(redirectedTo(paths.signup + "/complete"));
    expect(proof).not.toHaveBeenCalled();
  });

  it("offers the public tutorial and resumes pending PIN setup", async () => {
    session.mockResolvedValueOnce(null);
    expect((await WelcomeTutorial(route())).props.children.type).toBe(Introduction);
    session.mockResolvedValue({ userId: "applicant", needsJobsPinActivation: true });
    await expect(WelcomeTutorial(route())).rejects.toMatchObject(redirectedTo(paths.signup + "/setup-pin"));
    candidate.mockResolvedValue({ jobsPhone: "+12025550147" });
    expect((await SetupPin(route("1"))).props.children.type).toBe(SetupPinForm);
    expect(progress).not.toHaveBeenCalled();
  });

  it("shows the tutorial before the welcome page for a registered applicant", async () => {
    session.mockResolvedValue({ userId: "applicant", needsJobsPinActivation: false });
    progress.mockResolvedValue(null);
    await expect(RegistrationComplete(route())).rejects.toMatchObject(redirectedTo(paths.signup + "/introduction"));
    const page = await WelcomeTutorial(route());
    expect(page.props.children.type).toBe(Introduction);
    expect(page.props.current).toBe(1);
    const html = renderToString(page);
    expect(html).toMatch(/name="intent"[^>]*value="skip"|value="skip"[^>]*name="intent"/);
    expect(html).toContain("Skip to registration");
    expect(html).toContain("Introduction language");
    expect(html).toContain("Loading recording details");
    expect(html).not.toContain(">Replay<");
    expect(html).toContain("Play introduction");
    for (const code of ["en", "ml", "ta", "hi", "kn"]) expect(html).toContain('value="' + code + '"');
  });

  it("resumes the application after the tutorial", async () => {
    session.mockResolvedValue({ userId: "applicant", needsJobsPinActivation: false });
    progress.mockResolvedValue({ status: "DRAFT", emailProviderId: null });
    await expect(WelcomeTutorial(route())).rejects.toMatchObject(redirectedTo(paths.signup + "/about-you"));
    await expect(RegistrationComplete(route())).rejects.toMatchObject(redirectedTo(paths.signup + "/about-you"));
  });

  it.each([
    ["APPROVED", null, true], ["APPROVED", "sent", true],
    ["PENDING", null, false], ["REJECTED", null, false],
  ] as const)("links step 07 according to approval (%s, receipt %s)", async (status, emailProviderId, canEnter) => {
    session.mockResolvedValue({ userId: "applicant" });
    progress.mockResolvedValue({ status, emailProviderId, documents: [] });
    const html = renderToString(await RegistrationComplete(route()));
    const dashboardCard = /<a\b(?=[^>]*href="\/sites\/jobs\/gateway")(?=[^>]*aria-label="Open your dashboard")[^>]*>/;
    expect(dashboardCard.test(html)).toBe(canEnter);
  });

  it("keeps approval and confirmation clear when the recipient is unavailable", async () => {
    session.mockResolvedValue({ userId: "applicant" });
    progress.mockResolvedValue({ status: "APPROVED", emailRecipient: null, documents: [] });
    const html = renderToString(await RegistrationComplete(route()));
    expect(html).toContain("Your confirmation email is pending.");
    expect(html).toContain("Open your dashboard");
    expect(html).not.toContain("to null");
  });

  it("shows the reviewer’s reason alongside the decision", async () => {
    session.mockResolvedValue({ userId: "applicant" });
    progress.mockResolvedValue({ status: "REJECTED", remarks: "Required qualification missing.", documents: [] });
    const html = renderToString(await RegistrationComplete(route()));
    expect(html).toContain("Reviewer remarks");
    expect(html).toContain("Required qualification missing.");
    expect(html).toContain("Refresh status");
  });

  it("shows a tick for the accepted version and requests consent for the remaining policy", async () => {
    session.mockResolvedValue({ userId: "applicant" });
    const terms = { key: "participation", title: "Participation terms", version: "v1", body: "Terms", reviewedAt: new Date(), acceptedAt: new Date() };
    const incentive = { key: "incentive", title: "Incentive policy", version: "v2", body: "Policy", reviewedAt: null, acceptedAt: null };
    const row = { status: "DOCUMENT_REVIEW", revision: 3, documents: [terms, incentive] };
    progress.mockResolvedValue(row);
    const review = renderToString(await RegistrationComplete(route()));
    expect(review).toMatch(/Participation terms.*?lucide-check.*?Accepted/s);
    expect(review).toContain('value="accept-document"');
    expect(review).toContain('value="incentive"');
    expect(review).not.toContain('value="participation"');

    progress.mockResolvedValue({ ...row, status: "DOCUMENT_ACCEPTANCE", documents: [terms, { ...incentive, reviewedAt: new Date() }] });
    const confirm = renderToString(await RegistrationComplete(route()));
    expect(confirm).toContain('type="hidden" name="participation"');
    expect(confirm).toMatch(/<input(?=[^>]*type="checkbox")(?=[^>]*required)(?=[^>]*name="incentive")[^>]*>/);
  });
});
