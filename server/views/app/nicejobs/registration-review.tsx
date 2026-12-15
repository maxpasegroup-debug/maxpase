import { adminWorkspaceLabels } from "@client/lib/admin-work-areas";
import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import type { ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, CheckCheck, CircleCheck, CircleX, Clock3, FilePenLine, Files, ListChecks, Search, UsersRound } from "lucide-react";
import { AdminDirectoryFilters } from "@client/components/ui/admin-records-table";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Link } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { Button } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";
import { RegistrationAction } from "@client/app/app/nicejobs/registration-action";
import { dailyAvailabilityLabel } from "@client/lib/daily-availability";
import styles from "@client/app/app/nicejobs/registration.module.css";
import { directoryStatuses, registrationDirectory } from "@server/services/nicejobs/registration-directory";
import { registrationPolicies } from "@server/services/nicejobs/registration-documents";
import { DirectoryEmpty, DirectoryTable } from "./admin-directory-results";

const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replaceAll("_", " ");
const date = (d: Date | null | undefined) => d ? d.toISOString().replace("T", " ").slice(0, 16) + " UTC" : "—";
type Query = Record<string, string | string[] | undefined>;
type Href = (fields?: Record<string, string | undefined>) => string;
const pageNumber = (q: string | undefined) => Math.min(100000, Math.max(1, Number.parseInt(q || "1", 10) || 1));

function Facts({ items }: { items: [string, ReactNode][] }) {
  return <dl className={styles.facts}>{items.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value ?? "—"}</dd></div>)}</dl>;
}

async function ApplicationDetail({ actor, candidate, page, href }: { actor: string; candidate: string; page: number; href: Href }) {
  const data = await registrationDirectory.detail(actor, candidate, page);
  const u = data.applicant, r = u.niceJobsRegistration, answers = JSON.parse(r?.answers ?? "{}");
  const eligibility = r?.eligibility ? JSON.parse(r.eligibility) as { status: string; evidence: { field: string; operator: string; value: unknown; matched: boolean; needsReview: boolean }[] } : null;
  const waiting = r && ["PENDING", "UNDER_REVIEW"].includes(r.status) && u.id !== actor;
  const decisions = [...(r?.status === "PENDING" ? ["UNDER_REVIEW"] : []), "ADDITIONAL_INFORMATION_REQUIRED",
    ...(data.permissions.approve ? ["APPROVED"] : []), ...(data.permissions.reject ? ["REJECTED"] : [])];
  return <>
    <Link className={styles.back} href={href()}><ArrowLeft size={15} aria-hidden="true"/>Back to applications</Link>
    <section><h2>{u.person?.displayName ?? u.email}</h2><Facts items={[["Email", u.email], ["Mobile", u.jobsPhone || u.person?.phone],
      ["Participant ID", u.person?.niceJobsId], ["Registered", date(u.createdAt)], ["Application status", label(r?.status ?? "INTRODUCTION_REQUIRED")],
      ["Introduction", !r ? "Awaiting introduction" : r.introCompletedAt ? date(r.introCompletedAt) + " · " + r.introLanguage : "Skipped"]]}/></section>
    <section><h2>Application details</h2>{r?.submittedAt ? <Facts items={[["Submitted", date(r.submittedAt)], ["Name at submission", answers.name],
      ["Contact at submission", [answers.email, answers.phone].filter(Boolean).join(" · ")], ["Current situation", label(answers.aboutYou || "")],
      ["Age", answers.age], ["Education", answers.education], ["Location", answers.location], ["Daily availability", dailyAvailabilityLabel(answers.minutes)],
      ["Experience", answers.experience || "None provided"]]}/> : <p>Application awaiting submission.</p>}</section>
    <section><h2>Policy acceptance</h2>{r?.documents.length ? r.documents.map(d => <NativeDisclosure key={d.key} className={styles.document} title={d.title + " · " + d.version + " · " + (d.acceptedAt ? "Accepted" : "Awaiting acceptance")}>
      <Facts items={[["Presented", date(d.presentedAt)], ["Reviewed", date(d.reviewedAt)], ["Accepted", date(d.acceptedAt)]]}/>
      <p className={styles.policyText}>{d.body}</p></NativeDisclosure>) : <p>Documents have yet to be presented.</p>}</section>
    <section><h2>Eligibility checks</h2><p>{eligibility ? label(eligibility.status) : "Awaiting policy acceptance"}</p>
      {!!eligibility?.evidence.length && <ul>{eligibility.evidence.map((e, i) => <li key={i}>{e.field} {e.operator} {String(e.value)} · {e.needsReview ? "Requires review" : e.matched ? "Passed" : "Failed"}</li>)}</ul>}
      {waiting && data.permissions.evaluate && <RegistrationAction action="rerun" revision={r.revision} fields={{ candidate }} label="Re-run eligibility checks"/>}</section>
    {waiting && <section><h2>Review application</h2>
      <RegistrationAction action="decide" revision={r.revision} fields={{ candidate }} label="Record decision">
        <ChoiceField name="decision" label="Decision" required placeholder="Choose a decision" options={decisions.map(value => ({ value, label: label(value) }))}/>
        <TextAreaField name="remarks" label="Remarks for the applicant" description="Required for rejection or a request for additional information." maxLength={1000}/>
      </RegistrationAction></section>}
    {r?.status === "APPROVED" && <section><h2>Confirmation email</h2><Facts items={[["Status", label(r.emailStatus ?? "QUEUED")], ["Recipient", r.emailRecipient],
      ["Sent", date(r.emailSentAt)], ["Provider receipt", r.emailProviderId]]}/>
      {!r.emailProviderId && ["QUEUED", "RETRYING"].includes(r.emailStatus || "") && <RegistrationAction action="retry-email" revision={r.revision} fields={{ candidate }} label="Retry outstanding confirmation"/>}
      {r.emailProviderId && !["SUPPRESSED", "COMPLAINED"].includes(r.emailStatus || "") && <RegistrationAction action="resend-email" revision={r.revision} fields={{ candidate }} label="Resend confirmation email"/>}</section>}
    <section><h2>Application history</h2>{data.history.length ? <ol className={styles.history}>{data.history.map(e => {
      const meta = JSON.parse(e.metadata || "{}");
      return <li key={e.id}><strong>{label(e.action.split(".").at(-1)!)}</strong>{meta.status && " · " + label(meta.status)}
        <div>{date(e.createdAt)} · {e.actorUser?.email || "NICEJOBS"}</div>
        {meta.previousReceipt && <p>Previous confirmation · {meta.previousReceipt} · {label(meta.previousStatus || "SENT")}</p>}{meta.key && <p>{label(meta.key)} · {meta.version}</p>}{meta.eligibility && <p>{label(meta.eligibility)}</p>}{meta.remarks && <p>{meta.remarks}</p>}</li>;
    })}</ol> : <p>No history recorded.</p>}
    {page > 1 && <Link href={href({ candidate, historyPage: String(page - 1) })}>Previous history</Link>}{" "}
    {data.moreHistory && <Link href={href({ candidate, historyPage: String(page + 1) })}>Older history</Link>}</section>
  </>;
}

async function PolicyManagement({ actor, page, href }: { actor: string; page: number; href: Href }) {
  const catalog = await registrationPolicies.list(actor, page);
  const titles = { participation: "Participation terms", incentive: "Incentive policy" };
  return <><h2>Policy documents</h2>
    {Object.entries(titles).filter(([key]) => !catalog.current[key]).map(([key, name]) =>
      <Feedback key={key}>{name} has no active version. New applications can be saved as drafts until both policies are active.</Feedback>)}
    {catalog.canEdit && <NativeDisclosure className={styles.document} title="Create a draft version">
      <RegistrationAction action="policy" revision={0} fields={{ operation: "create" }} label="Create draft">
        <ChoiceField required name="key" label="Policy type" options={Object.entries(titles).map(([value, name]) => ({ value, label: name }))}/>
        <TextField name="version" label="Version" placeholder="e.g. 2026-12-08.2" isRequired maxLength={80}/>
        <TextField name="title" label="Full document title" isRequired maxLength={200}/>
        <TextAreaField name="body" label="Full policy text" isRequired maxLength={32000} minRows={6}/>
      </RegistrationAction></NativeDisclosure>}
    {catalog.policies.map(p => {
      const fields = { key: p.key, version: p.version };
      return <NativeDisclosure key={p.key + p.version} className={styles.document} title={p.title + " · " + p.version + " · " + (p.active ? "Active" : p.publishedAt ? "Inactive" : "Draft")}>
        <p>{titles[p.key as keyof typeof titles]} · {p.publishedAt ? "Published " + date(p.publishedAt) : "Created " + date(p.createdAt)}</p>
        {!p.publishedAt && catalog.canEdit ? <RegistrationAction action="policy" revision={p.revision} fields={{ ...fields, operation: "edit" }} label="Save draft">
          <TextField name="title" label="Full document title" defaultValue={p.title} maxLength={200} isRequired/>
          <TextAreaField name="body" label="Full policy text" defaultValue={p.body} maxLength={32000} minRows={6} isRequired/>
        </RegistrationAction> : <p className={styles.policyText}>{p.body}</p>}
        {catalog.canPublish && <RegistrationAction action="policy" revision={p.revision}
          fields={{ ...fields, operation: p.active ? "deactivate" : p.publishedAt ? "activate" : "publish", expectedActive: catalog.current[p.key] ?? "" }}
          label={p.active ? "Deactivate version" : p.publishedAt ? "Activate version" : "Publish and activate"}/>}
      </NativeDisclosure>;
    })}
    <nav className={styles.filters}>{page > 1 && <Link href={href({ tab: "policies", page: String(page - 1) })}>Previous versions page</Link>}
      {catalog.more && <Link href={href({ tab: "policies", page: String(page + 1) })}>More versions</Link>}</nav></>;
}

export async function RegistrationReview({ userId, base, query, realm }: { userId: string; base: string; query: Query; realm: string }) {
  const field = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const view = "registration-review", policy = field("tab") === "policies";
  const status = directoryStatuses.find(value => value === field("status")) ?? "ALL", search = (field("search") || "").slice(0, 120);
  const href: Href = (fields = {}) => {
    const params = new URLSearchParams({ view });
    for (const [k, v] of Object.entries({ companyId: field("companyId"), divisionId: field("divisionId"), control: field("control"),
      status, search, after: field("after"), ...fields })) if (v) params.set(k, v);
    return base + "?" + params.toString();
  };
  const candidate = field("candidate");
  const layout = realm === "jobs" ? `${styles.panel} ${styles.management}` : styles.panel;
  const title = realm === "jobs" ? adminWorkspaceLabels["registration-review"] : "Onboarding Management";
  const header = <header><h1>{title}</h1><AdminTabNav aria-label={title} className={styles.tabs}>
    <Link href={href()} aria-current={!policy ? "page" : undefined}><UsersRound size={16} aria-hidden="true"/>{realm === "jobs" ? "Registrations" : "Applications"}</Link>
    <Link href={href({ tab: "policies" })} aria-current={policy ? "page" : undefined}><Files size={16} aria-hidden="true"/>Policies</Link></AdminTabNav></header>;
  if (policy) return <section className={layout}>{header}<PolicyManagement actor={userId} page={pageNumber(field("page"))} href={href}/></section>;
  if (candidate) return <section className={layout}>{header}<ApplicationDetail actor={userId} candidate={candidate} page={pageNumber(field("historyPage"))} href={href}/></section>;
  const { overview, applications, next } = await registrationDirectory.list(userId, { status, search, after: field("after") });
  const counts = [
    { filter: "SUBMITTED", title: "Total applications", value: overview.total, Icon: UsersRound },
    { filter: "PENDING", title: "Pending applications", value: overview.pending, Icon: Clock3 },
    { filter: "UNDER_REVIEW", title: "Under review", value: overview.underReview, Icon: ListChecks },
    { filter: "APPROVED", title: "Approved applications", value: overview.approved, Icon: CircleCheck },
    { filter: "REJECTED", title: "Rejected applications", value: overview.rejected, Icon: CircleX },
    { filter: "INCOMPLETE", title: "Incomplete registrations", value: overview.incomplete, Icon: FilePenLine },
  ];
  return <section className={layout}>{header}<nav className={styles.metricLinks} aria-label="Filter applications by status">
    {counts.map(({ filter, title, value, Icon }) => <Link key={filter} href={href({ status: filter, search: undefined, after: undefined }) + "#application-queue"}
      prefetch={false} aria-current={status === filter && !search ? "true" : undefined}>
      <Icon size={17} aria-hidden="true"/><span>{title}</span><strong>{value.toLocaleString("en")}</strong>
    </Link>)}
    </nav>
    <section id="application-queue" className={styles.queue} aria-label="Applications"><AdminDirectoryFilters title="Applications" active={Boolean(search || status !== "ALL")}><Form action={base} method="get" className="nj-filters"><HiddenField name="view" value={view}/>
      {["companyId", "divisionId", "control"].map(k => field(k) && <HiddenField key={k} name={k} value={field(k)!}/>)}
      <TextField type="search" name="search" label="Applicant name or email" placeholder="Search applicants" startContent={<Search size={16} aria-hidden="true"/>} key={search} defaultValue={search} maxLength={120}/>
      <ChoiceField name="status" label="Application status" key={status} defaultValue={status} options={directoryStatuses.map(value => ({ value, label: label(value) }))}/>
      <Button type="submit">Apply filters</Button>{(search || status !== "ALL") && <Link href={href({ status: "ALL", search: undefined, after: undefined })}>Clear filters</Link>}</Form></AdminDirectoryFilters>
    {!applications.length ? <DirectoryEmpty>{search || status !== "ALL" ? "No applications match these filters." : "No registrations yet."}</DirectoryEmpty> : <DirectoryTable realm={realm} className="nj-table" label="Onboarding applications"
      columns={["Applicant", "Registered", "Application status", "Checks", "Review status", "Actions"]}
      rows={applications.map(row => {
        const actionable = row.status === "PENDING" || row.status === "UNDER_REVIEW";
        const acceptance = row.accepted + " of 2 accepted";
        return { key: row.userId, sortValues: [row.name, row.registeredAt.toISOString(), label(row.status), label(row.eligibility) + " " + acceptance, label(row.review), row.name],
          cells: [<div key="name" className={styles.cellStack}><strong>{row.name}</strong>{row.name !== row.email && <small>{row.email}</small>}</div>,
            <time key="date" dateTime={row.registeredAt.toISOString()} title={date(row.registeredAt)}>{row.registeredAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</time>,
            <span key="status" className={styles.status} data-status={row.status}>{label(row.status)}</span>,
            <div className={styles.cellStack} key="checks"><span>Eligibility · {label(row.eligibility)}</span><small className={styles.accepted} data-complete={row.accepted === 2}>{row.accepted === 2 && <CheckCheck size={14} aria-hidden="true"/>}{acceptance}</small></div>, label(row.review),
            <Link key="open" className={styles.review} href={href({ candidate: row.userId })} aria-label={"Open application for " + row.name}>{actionable ? "Review" : "View"}<ArrowUpRight size={13} aria-hidden="true"/></Link>] };
      })}/>}
    <nav className={styles.filters}>{field("after") && <Link href={href({ after: undefined })}>First page</Link>}{next && <Link href={href({ after: next })}>Next page</Link>}</nav></section></section>;
}
