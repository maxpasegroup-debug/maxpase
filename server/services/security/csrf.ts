import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "@server/config";
import { jobsAdminCookie, type JobsWorkspace } from "../portals/jobs-workspace";

type CookieReader = { get(name: string): { value: string } | undefined };
export const csrfCookie =
  process.env.NODE_ENV === "production"
    ? "__Host-nicejobs-csrf"
    : "nicejobs-csrf";
export const validSeed = (value?: string) => /^[a-f0-9]{64}$/.test(value ?? "");

export function csrfToken(jar: CookieReader, workspace: JobsWorkspace = "participant") {
  const seed = jar.get(csrfCookie)?.value;
  if (!validSeed(seed)) return "";
  const binding = [
    seed,
    jar.get(workspace === "admin" ? jobsAdminCookie : "nice_jobs_session")?.value ?? "",
    jar.get(config.AUTH_COOKIE_NAME)?.value ?? "",
  ];
  if (workspace === "admin") binding.push(workspace);
  return createHmac("sha256", config.AUTH_SECRET)
    .update("browser-csrf-v1:" + JSON.stringify(binding))
    .digest("hex");
}

export function validCsrf(jar: CookieReader, supplied: unknown, workspace: JobsWorkspace = "participant") {
  if (typeof supplied !== "string" || !validSeed(supplied)) return false;
  const expected = csrfToken(jar, workspace);
  return (
    expected.length === supplied.length &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))
  );
}
