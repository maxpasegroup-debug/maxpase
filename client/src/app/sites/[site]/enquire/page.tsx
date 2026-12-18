import { requestPortal } from "@server/services/portals/request";
import { levelLeads } from "@server/services/nicejobs/level-leads";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { EnquiryForm, EnquiryHeader } from "@client/app/app/nicejobs/level-workflow-forms";
import { Anchor } from "@client/components/ui/navigation";
import s from "@client/app/app/nicejobs/level-workflow.module.css";

export const metadata = { title: "Programme enquiry | Nice Jobs", robots: { index: false, follow: false }, referrer: "no-referrer" as const };
export default async function Enquire({ params, searchParams }: {
  params: Promise<{ site: string }>; searchParams: Promise<{ ref?: string }>;
}) {
  const { paths } = await requestPortal((await params).site);
  const token = (await searchParams).ref;
  const job = typeof token === "string" && token.length === 36 ? (await dashboardRead(() => levelLeads.publicForm(token))).data : null;
  return <main className={s.public}><section className={s.panel}>
    <EnquiryHeader/>
    {job && token ? <><h1>{job.title}</h1><p>Leave your details to learn more about the programme.</p>
      <EnquiryForm token={token}/></> : <><h1>Link unavailable</h1><p>Ask your advisor for a new enquiry link.</p></>}
    <Anchor href={paths.home.replace(/\/$/, "") + "/privacy"}>Privacy policy</Anchor>
  </section></main>;
}
