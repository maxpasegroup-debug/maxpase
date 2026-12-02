import { RequestCookies } from "@edge-runtime/cookies";
import { afterEach, expect, it, vi } from "vitest";
import { csrfCookie, csrfToken, validCsrf } from "@server/services/security/csrf";
import { signFormRequest, validFormRequest } from "@server/services/security/form-transport";

afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
function configure() {
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/security_test");
  vi.stubEnv("AUTH_SECRET", "request-security-test-only-key-with-32-bytes");
}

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
