import { localHost } from "../portals/sites";

export const demoCookie = "nicejobs_local_demo";
export const demoGateway = "/sites/jobs/gateway";

export function demoEnabled() {
  return process.env.NODE_ENV === "development" && process.env.NICEJOBS_DEMO === "1";
}

export function allowDemo(host: string | null) {
  return demoEnabled() && localHost(host);
}

export function validDemoId(value?: string): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

// A demo command may return to a view of the local gateway only.
export function demoDestination(raw: unknown, host: string | null) {
  if (typeof raw !== "string" || !host || raw.length > 2048) return demoGateway;
  try {
    const target = new URL(raw, "http://" + host);
    if (target.host === host && ["http:", "https:"].includes(target.protocol) && [demoGateway,"/gateway"].includes(target.pathname)) {
      target.searchParams.delete("demoNotice");
      target.searchParams.delete("demo");
      return demoGateway + target.search;
    }
  } catch { /* A malformed destination returns to Today. */ }
  return demoGateway;
}
