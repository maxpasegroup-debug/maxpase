import { localHost } from "../portals/sites";

export const pbaDemoPath = "/sites/jobs/aira/apply";
export const pbaDemoAdvisor = "DEMO-ADVISOR-001";
export const pbaDemoLink = pbaDemoPath + "?ref=" + pbaDemoAdvisor;
export const pbaReceiptCookie = "nicejobs_pba_demo_receipt";
export const pbaDemoIncentive = 1000;
export const callTimes = ["Morning", "Afternoon", "Evening"] as const;
export type PbaEntryMethod = "student" | "advisor" | "admin";

export function localPbaDemo(host: string | null) {
  return process.env.NODE_ENV === "development" && localHost(host);
}
