import { headers } from "next/headers";
import { Link } from "@client/components/ui/navigation";
import { Disclosure } from "@client/components/ui/disclosure";
import { ResourceShare } from "@client/app/app/nicejobs/resource-share";
import { ManualPbaForm } from "@client/app/sites/[site]/aira/apply/pba-form";
import { localPbaDemo, pbaDemoLink, pbaDemoPath } from "@server/services/demo/pba-template";
import { pbaAdvisorActor, pbaReceiptName, withPbaDemo } from "@server/services/demo/pba-admissions";
import { demoGateway } from "@server/services/demo/access";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import ui from "@client/app/app/nicejobs/overview.module.css";

export async function PbaDemoShare() {
  const h = await headers();
  const host = h.get("host");
  if (!localPbaDemo(host)) return null;
  const { data: actor } = await dashboardRead(() => pbaAdvisorActor(host));
  const path = actor ? pbaDemoPath + "?ref=" + withPbaDemo(host, store => store.advisorCode(actor)) : pbaDemoLink;
  const protocol = h.get("x-forwarded-proto") === "https" ? "https" : "http";
  const url = new URL(path, protocol + "://" + host).href;
  return <section className={ui.card}><h2>PBA admissions demo</h2>
    <p>{actor ? "Students who apply through your link appear in your Admission Tracker." : "Use this sample Academic Advisor link to try a student application with fictional details."}</p>
    <Link href={path}>Open the student form</Link>
    <ResourceShare label="Share the demo referral link" material={{ title: "AIRA Startup Skool · PBA demo", text: "Try the PBA application with fictional details.", url }}/>
    {actor && <Link href={demoGateway + "?view=admission-tracker&pbaEntry=manual#pba-entry"}>Enter a student application manually</Link>}
  </section>;
}

export async function PbaAdvisorIntake({ open, receipt }: { open: boolean; receipt?: string | string[] }) {
  const host = (await headers()).get("host");
  if (!localPbaDemo(host)) return null;
  const { data: actor } = await dashboardRead(() => pbaAdvisorActor(host));
  if (!actor) return null;
  const savedName = await pbaReceiptName(receipt, actor);
  const { rows } = withPbaDemo(host, store => store.list(undefined, store.advisorCode(actor)));
  return <section id="pba-entry" className={ui.card}><h2>PBA demo applications</h2>
    <Disclosure title="Enter a student application manually" defaultOpen={open}>
      <p>Use fictional student details. Your advisor code is attached automatically.</p>
      <ManualPbaForm key={savedName && typeof receipt === "string" ? receipt : "new"} method="advisor" savedName={savedName}/>
    </Disclosure>
    {rows.length > 0 && <><h3>Recent applications</h3><ul>{rows.map(row => <li key={row.id}>
      {row.fullName} · {row.refundedAt ? "Fully refunded" : row.verifiedAt ? "Verified" : "Awaiting verification"}
    </li>)}</ul></>}
  </section>;
}
