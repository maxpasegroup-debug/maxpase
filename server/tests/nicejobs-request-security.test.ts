import { RequestCookies } from "@edge-runtime/cookies";
import { afterEach, expect, it, vi } from "vitest";
import { csrfCookie, csrfToken, validCsrf } from "@server/services/security/csrf";
import { signFormRequest, validFormRequest } from "@server/services/security/form-transport";
import { signPortalContext, verifyPortalContext } from "@server/services/portals/context-proof";
import { siteByHost, siteById, validatePortalOrigin } from "@server/services/portals/sites";

afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
function configure() {
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/security_test");
  vi.stubEnv("AUTH_SECRET", "request-security-test-only-key-with-32-bytes");
}

it("recognizes the configured Railway portal and validates its form origin", async () => {
  const host = "nicejobs-production.up.railway.app";
  const origin = "https://" + host;
  const site = siteById("jobs")!;
  const secret = "test-only-portal-signing-secret-32-bytes";
  vi.stubEnv("APP_ORIGIN", origin);
  expect(siteByHost(host)).toBe(site);
  expect(siteByHost("nicejobs.online")).toBe(site);
  expect(siteByHost("other.up.railway.app")).toBeUndefined();
  expect(siteByHost(host + ".example.test")).toBeUndefined();
  expect(siteByHost(host + ":8000")).toBeUndefined();
  expect(() => validatePortalOrigin(site, host, origin, false)).not.toThrow();
  expect(() => validatePortalOrigin(site, host, "https://other.up.railway.app", false)).toThrow();
  const proof = await signPortalContext(site, host, secret);
  expect((await verifyPortalContext(proof, secret))?.host).toBe(host);
  for (const invalid of ["", "http://" + host, origin + "/path", "https://unrelated.example"]) {
    vi.stubEnv("APP_ORIGIN", invalid);
    expect(siteByHost(host)).toBeUndefined();
    expect(siteByHost("unrelated.example")).toBeUndefined();
    expect(await verifyPortalContext(proof, secret)).toBeNull();
  }
});

it("binds form tokens to the browser seed and current sign-in session", () => {
  configure();
  const jar = new RequestCookies(new Headers());
  expect(validCsrf(jar, "")).toBe(false);
  jar.set(csrfCookie, "a".repeat(64));
  const guest = csrfToken(jar);
  expect(validCsrf(jar, guest)).toBe(true);
  jar.set("nice_jobs_session", "first-session");
  expect(validCsrf(jar, guest)).toBe(false);
  const signedIn = csrfToken(jar);
  jar.set("nice_jobs_session", "second-session");
  expect(validCsrf(jar, signedIn)).toBe(false);
  jar.delete("nice_jobs_session");
  jar.set(csrfCookie, "b".repeat(64));
  expect(validCsrf(jar, guest)).toBe(false);
});

it("keeps admin and participant form tokens independent across sign-ins and sign-outs", () => {
  configure();
  const jar = new RequestCookies(new Headers());
  jar.set(csrfCookie, "b".repeat(64));
  jar.set("nice_jobs_session", "participant");
  const participant = csrfToken(jar);
  jar.set("nice_jobs_admin_session", "administrator");
  const admin = csrfToken(jar, "admin");
  expect(validCsrf(jar, participant)).toBe(true);
  expect(validCsrf(jar, participant, "admin")).toBe(false);
  expect(validCsrf(jar, admin)).toBe(false);
  jar.delete("nice_jobs_session");
  expect(validCsrf(jar, admin, "admin")).toBe(true);
  expect(validCsrf(jar, participant)).toBe(false);
  jar.delete("nice_jobs_admin_session");
  expect(validCsrf(jar, admin, "admin")).toBe(false);
});

it("limits internal form proofs to one route and 30 seconds", async () => {
  configure();
  vi.useFakeTimers();
  const path = "/api/jobs/forms/portal/jobs-phone-login";
  const proof = await signFormRequest(path);
  expect(await validFormRequest(path, proof)).toBe(true);
  expect(await validFormRequest(path + "-other", proof)).toBe(false);
  expect(await validFormRequest(path)).toBe(false);
  vi.advanceTimersByTime(31_000);
  expect(await validFormRequest(path, proof)).toBe(false);
});
