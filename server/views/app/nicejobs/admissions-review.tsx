import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { Activity, ArrowLeft, ClipboardList, FlaskConical, Layers3, Plus } from "lucide-react";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import { TextField } from "@client/components/ui/form-fields";
import { Link } from "@client/components/ui/navigation";
import { adminHistory } from "@server/services/nicejobs/admin-history";
import { niceJobsSourceService } from "@server/services/nicejobs/source-events";
import { historyHref, historyInput, type HistoryQuery } from "./admin-history-filters";
import { AdmissionQueue } from "./admission-queue";
import { CompanyEvents, OpportunityCapacity } from "./admission-sources";
import { PbaDemoAdmissions, pbaReviewHost } from "./pba-demo";
import ui from "@client/app/app/nicejobs/admissions-review.module.css";

function RecordAdmission({ realm }: { realm: string }) {
  return <section className={ui.panel}>
    <header className={ui.panelHead}><div><h2>Record an admission</h2><p>Use the references from the company platform. A separate reviewer will verify the evidence.</p></div></header>
    <div className={ui.intake}><JobForm realm={realm} operation="admission-record" label="Record for independent review">
      <fieldset><legend>Admission references</legend>
        <TextField name="externalAdmissionId" isRequired maxLength={200} label="External admission ID"/>
        <TextField name="token" isRequired maxLength={200} label="Referral token" description="Use the token from the destination application."/>
        <TextField name="externalApplicationId" maxLength={200} label="External enquiry or application ID (optional)"/>
        <TextField name="enquiryId" maxLength={200} label="NiceJobs enquiry ID (optional)" description="Find the participant’s enquiry ID in the Lead Pool."/>
      </fieldset>
      <fieldset><legend>Supporting evidence</legend>
        <TextField name="eventReference" isRequired maxLength={200} label="Unique event reference"/>
        <TextField name="evidenceReference" isRequired maxLength={200} label="Evidence reference"/>
      </fieldset>
    </JobForm></div>
  </section>;
}

const tabs = [
  { id: "queue", label: "Review queue", Icon: ClipboardList },
  { id: "capacity", label: "Opportunity capacity", Icon: Layers3 },
  { id: "events", label: "Company events", Icon: Activity },
  { id: "demo", label: "PBA demo", Icon: FlaskConical },
];

export async function AdmissionsReview({ userId, realm, base, query = {} }: { userId: string; realm: string; base: string; query?: HistoryQuery }) {
  const input = historyInput(query, ["status", "evidence", "enquiry", "opportunity", "admissionQueue"]);
  const [page, demoHost] = await Promise.all([
    adminHistory.admissions(userId, input),
    realm === "jobs" ? pbaReviewHost(userId) : null,
  ]);
  const available = tabs.filter(tab => tab.id !== "demo" || demoHost);
  // Earlier demo receipts and pagination links also land on this view.
  const section = query.section === "intake" ? "intake" : available.find(tab => tab.id === query.section)?.id ??
    (!query.section && demoHost && (query.pbaEntry || query.pbaSaved || query.pbaBefore) ? "demo" : "queue");
  const url = (id: string) => historyHref(base, "admissions", { ...input, companyId: page.companyId, section: id === "queue" ? undefined : id }, typeof input.cursor === "string" ? input.cursor : undefined);
  const sources = section === "events" || section === "capacity" ? await niceJobsSourceService.list(userId, { companyId: page.companyId, divisionId: input.divisionId }) : null;
  return <section className={ui.workspace}>
    <header className={ui.heading}><div><h1>Admission verification</h1><p>Review admission records and their supporting evidence.</p></div>
      {section === "intake" ? <Link className={ui.back} href={url("queue")}><ArrowLeft size={16} aria-hidden="true"/>Back to queue</Link> :
        <Link className={ui.primary} href={url("intake")}><Plus size={18} aria-hidden="true"/>Record admission</Link>}
    </header>
    <AdminTabNav className={ui.tabs} aria-label="Admission workspace">
      {available.map(({ id, label, Icon }) => <Link key={id} id={id === "demo" && section !== "demo" ? "pba-demo" : undefined}
        href={url(id)} aria-current={id === section ? "page" : undefined}><Icon size={16} aria-hidden="true"/>{label}</Link>)}
    </AdminTabNav>
    {section === "queue" && <AdmissionQueue realm={realm} base={base} page={page} input={input}/>}
    {section === "intake" && <RecordAdmission realm={realm}/>}
    {section === "capacity" && sources && <OpportunityCapacity sources={sources}/>}
    {section === "events" && sources && <CompanyEvents sources={sources} userId={userId} realm={realm}/>}
    {section === "demo" && <PbaDemoAdmissions userId={userId} listHref={url("demo")} before={query.pbaBefore} manualEntry={query.pbaEntry === "manual"} receipt={query.pbaSaved}/>}
  </section>;
}
