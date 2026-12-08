import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { localPbaDemo, pbaDemoAdvisor } from "@server/services/demo/pba-template";
import { pbaReceiptName, withPbaDemo } from "@server/services/demo/pba-admissions";
import { PbaApplicationForm } from "./pba-form";

export const metadata = { title: "PBA application demo | AIRA Startup Skool", robots: { index: false, follow: false } };

export default async function PbaAdmission({ params, searchParams }: {
  params: Promise<{ site: string }>;
  searchParams: Promise<{ ref?: string | string[]; received?: string }>;
}) {
  const host = (await headers()).get("host");
  if ((await params).site !== "jobs" || !localPbaDemo(host)) notFound();
  const { ref, received } = await searchParams;
  const referral = typeof ref === "string" && (ref === pbaDemoAdvisor ||
    (ref.length <= 64 && withPbaDemo(host, store => store.knownReferral(ref)))) ? ref : null;
  const firstName = await pbaReceiptName(received);
  return <PbaApplicationForm key={JSON.stringify(ref) ?? "direct"} referral={referral}
    firstName={firstName} invalidReferral={ref !== undefined && !referral}/>;
}
