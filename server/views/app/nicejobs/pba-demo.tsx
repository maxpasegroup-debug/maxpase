import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
import { cache } from "react";
import { headers } from "next/headers";
import { Link } from "@client/components/ui/navigation";
import { TextField } from "@client/components/ui/form-fields";
import { Disclosure } from "@client/components/ui/disclosure";
import { ResourceShare } from "@client/app/app/nicejobs/resource-share";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import { ManualPbaForm } from "@client/app/sites/[site]/aira/apply/pba-form";
import { localPbaDemo, pbaDemoLink, pbaDemoPath } from "@server/services/demo/pba-template";
import { pbaAdvisorActor, pbaDemoAdmin, pbaEntitlement, pbaReceiptName, withPbaDemo } from "@server/services/demo/pba-admissions";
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

export const pbaReviewHost = cache(async (userId: string) => {
  const host = (await headers()).get("host");
  return localPbaDemo(host) && await pbaDemoAdmin() === userId ? host : null;
});

export async function PbaDemoAdmissions({ userId, listHref, before, manualEntry, receipt }: {
  userId: string; listHref: string; before?: string | string[]; manualEntry: boolean; receipt?: string | string[];
}) {
  const host = await pbaReviewHost(userId);
  if (!host) return null;
  const savedName = await pbaReceiptName(receipt, userId);
  const cursor = typeof before === "string" && /^[1-9]\d*$/.test(before) ? Number(before) : undefined;
  const page = withPbaDemo(host, store => store.list(Number.isSafeInteger(cursor) ? cursor : undefined));
  return <section id="pba-demo" className={ui.card}>
    <h2>PBA demo applications</h2>
    <p>Use fictional details. A referred enrollment with verified payment earns a sample ₹1,000, due by the 10th of the next month. Duplicate enrollments and full refunds are excluded.</p>
    <AdminNavLink href={pbaDemoLink}>Open the student referral form</AdminNavLink>
    <Disclosure title="Enter student details manually" defaultOpen={manualEntry}>
      <ManualPbaForm key={savedName && typeof receipt === "string" ? receipt : "new"} method="admin" savedName={savedName}/>
    </Disclosure>
    {page.rows.length === 0 && <p>No demo applications on this page.</p>}
    {page.rows.map(row => {
      const earning = pbaEntitlement(row);
      const status = row.refundedAt ? "Fully refunded" : row.verifiedAt ? "Enrollment and payment verified" : "Awaiting verification";
      return <Disclosure key={row.id} title={row.fullName + " · " + status}>
        <dl className="nj-detail">
          <div><dt>Contact</dt><dd>{row.mobile}{row.email && " · " + row.email}</dd></div>
          <div><dt>Preferred call time</dt><dd>{row.callTime}</dd></div>
          <div><dt>Entry method</dt><dd>{{ advisor: "Entered by advisor", admin: "Entered by admin", student: "Student form" }[row.entryMethod]}</dd></div>
          <div><dt>Advisor</dt><dd>{row.referral ?? "Direct application"}</dd></div>
          {row.enrollment && <div><dt>Enrollment reference</dt><dd>{row.enrollment}</dd></div>}
          <div><dt>Demo incentive</dt><dd>{earning ? "₹" + earning.rupees.toLocaleString("en-IN") + " · due by " + earning.due : "₹0"}</dd></div>
        </dl>
        {!row.verifiedAt && <JobForm realm="jobs" operation="pba-demo-verify" id={String(row.id)} label="Verify enrollment and payment">
          <TextField name="enrollment" label="Verified enrollment reference" maxLength={120} isRequired/>
        </JobForm>}
        {row.verifiedAt && !row.refundedAt && <JobForm realm="jobs" operation="pba-demo-refund" id={String(row.id)} label="Record full refund" confirm/>}
      </Disclosure>;
    })}
    {page.next && <Link href={listHref + "&pbaBefore=" + page.next + "#pba-demo"}>Older demo applications</Link>}
    {cursor && <Link href={listHref + "#pba-demo"}>Latest demo applications</Link>}
  </section>;
}
