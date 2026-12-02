import { renderToString } from "react-dom/server";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Signup from "@server/views/sites/[site]/signup/page";
import { SignupIntroduction } from "@client/app/sites/jobs-ui/signup-introduction";
import { Introduction } from "@client/app/sites/jobs-ui/start-now";
import { ApplicantPhoneSignupForm } from "@client/app/sites/[site]/signup/phone-form";

const paths = { home: "/sites/jobs", login: "/sites/jobs/login", signup: "/sites/jobs/signup" };
const proof = vi.hoisted(() => vi.fn());
vi.mock("@server/services/portals/request", () => ({ requestPortal: async () => ({ site: { id: "jobs" }, paths }) }));
vi.mock("@server/services/auth/jobs-intro-proof", () => ({ hasJobsIntroCompletion: proof }));
vi.mock("@server/view-actions/ssr-function", () => ({ submitPinLogin: vi.fn(), submitPinRegistration: vi.fn(), finishRegistration: vi.fn(), introductionCatalog: vi.fn(), jobsPhoneSignupAction: vi.fn(), startIntroduction: vi.fn(), updateIntroduction: vi.fn() }));
vi.mock("@client/app/sites/jobs-ui/account-drawer", () => ({
  useAccountDrawerControls: () => ({ dismiss: vi.fn(), saving: false, setSaving: vi.fn(), language: "", setLanguage: vi.fn() }),
  useAccountDrawerDismiss: () => vi.fn()
}));

const entry = (intro?: string) => Signup({ params: Promise.resolve({ site: "jobs" }), searchParams: Promise.resolve({ intro }) });

describe("signup drawer entry", () => {
  afterEach(() => {
    proof.mockReset();
    vi.unstubAllEnvs();
  });

  it.each([
    ["development", "true", true],
    ["development", "false", false],
    ["production", "true", false],
  ] as const)("selects the database-backed PIN signup flow in %s with the OTP test flag set to %s", async (mode, flag, expected) => {
    vi.stubEnv("NODE_ENV", mode);
    vi.stubEnv("NICEJOBS_DEV_SKIP_EMAIL_OTP", flag);
    vi.stubEnv("DATABASE_URL", "postgresql://cluster.example.invalid/nicejobs");
    proof.mockResolvedValueOnce(false);
    expect((await entry("1")).props.localPinSignup).toBe(expected);
    expect((await entry()).props.localPinSignup).toBe(expected);
  });

  it("renders the tutorial before the drawer portal mounts on a direct visit", async () => {
    const page = await entry("1");
    expect(page.type).toBe(SignupIntroduction);
    const html = renderToString(page);
    expect(html).toContain("Choose your language");
    expect(html).toMatch(/<a\b[^>]*href="\/sites\/jobs\/signup"[^>]*>Skip introduction/);
    for (const code of ["en", "ml", "ta", "hi", "kn"]) {
      const option = html.match(new RegExp(`<option\\b[^>]*value="${code}"[^>]*>`))?.[0];
      expect(option).toBeDefined();
      expect(option).not.toContain("disabled");
    }
  });

  it("offers a direct signup link in the pending production drawer before choosing a language", () => {
    vi.stubEnv("NODE_ENV", "production");
    const html = renderToString(createElement(Introduction, {
      signup: "/signup", selectedLanguage: "", setSelectedLanguage: vi.fn(), languageMenuOpen: false,
      setLanguageMenuOpen: vi.fn(), onClose: vi.fn(), saving: false, setSaving: vi.fn()
    }));
    expect(html).toMatch(/<a\b[^>]*href="\/signup"[^>]*>Skip introduction/);
  });

  it("uses the completion cookie to restore the account form on refresh", async () => {
    proof.mockResolvedValueOnce(true);
    const restored = await entry("1");
    expect(restored.type).toBe(SignupIntroduction);
    expect(restored.props.completed).toBe(true);
    expect(renderToString(restored)).toContain('name="displayName"');
  });

  it("opens the production account form directly without playback", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const page = await entry();
    expect(page.type).toBe(ApplicantPhoneSignupForm);
    expect(renderToString(page)).toContain('name="displayName"');
    expect(proof).not.toHaveBeenCalled();
  });
});
