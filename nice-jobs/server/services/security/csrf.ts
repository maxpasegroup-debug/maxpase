import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "@server/config";

type CookieReader = { get(name: string): { value: string } | undefined };
export const csrfCookie =
  process.env.NODE_ENV === "production"
    ? "__Host-nicejobs-csrf"
    : "nicejobs-csrf";
export const validSeed = (value?: string) => /^[a-f0-9]{64}$/.test(value ?? "");

export function csrfToken(jar: CookieReader) {
  const seed = jar.get(csrfCookie)?.value;
  if (!validSeed(seed)) return "";
  const binding = [
    seed,
    jar.get("nice_jobs_session")?.value ?? "",
    jar.get(config.AUTH_COOKIE_NAME)?.value ?? "",
  ];
  return createHmac("sha256", config.AUTH_SECRET)
    .update("browser-csrf-v1:" + JSON.stringify(binding))
    .digest("hex");
}

export function validCsrf(jar: CookieReader, supplied: unknown) {
  if (typeof supplied !== "string" || !validSeed(supplied)) return false;
  const expected = csrfToken(jar);
  return (
    expected.length === supplied.length &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))
  );
}
