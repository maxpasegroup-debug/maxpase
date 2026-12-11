import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { StaffAccessForm } from "@client/app/app/nicejobs/staff-access-form";
import { staffRoleManagement } from "@server/services/nicejobs/staff-role-management";
import { Link } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField } from "@client/components/ui/form-fields";
import { Button } from "@client/components/ui/primitives";
import { DirectoryEmpty, DirectoryTable } from "./admin-directory-results";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { participantManagement as service } from "@server/services/nicejobs/participant-management";
import { JobForm } from "@client/app/app/nicejobs/job-form";
import { AccountLifecyclePanel } from "./account-lifecycle-panel";
import { accountStatusLabels } from "@client/lib/nicejobs-account-status";

type Query = Record<string, string | string[] | undefined>;
const day = (value: string | Date) => new Date(value).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const label = (value: string) => value.replaceAll("_", " ").toLowerCase();

export async function ParticipantManagementWorkspace({ userId, base, realm, view, query }: { userId: string; base: string; realm: string; view: string; query: Query }) {
  const field = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const scope = { companyId: field("companyId"), divisionId: field("divisionId") };
  const search = field("search"), after = field("cursor"), participantId = field("participantId");
  const setup = view === "registered-participants" && field("setup") === "incomplete" ? "incomplete" : undefined;
  const href = (destination: string, params: Record<string, string | undefined> = {}) => {
    const path = new URL(niceJobsControlHref(base, destination, scope), "https://nicejobs.local");
    for (const [key, value] of Object.entries(params)) if (value) path.searchParams.set(key, value);
    return path.pathname + path.search;
  };
  if (view === "registered-participants" && participantId) {
    const data = await service.detail(userId, participantId, scope, field("historyAfter"));
    const { participant, account, consent } = data;
    return <section className="nj-workspace"><AdminNavLink back href={href(view, { setup, search, cursor: after })}>{setup ? "Back to incomplete profiles" : "Back to registered participants"}</AdminNavLink>
      <h1>{participant.name}</h1><p>{participant.niceJobsId ?? "Participant ID pending"} · Registered {day(participant.registeredAt)} UTC</p>
      {account && <><h2>Account</h2><dl className="nj-data-list">
        {realm !== "jobs" && <div><dt>Status</dt><dd>{label(account.status)}</dd></div>}
        {account.status === "ARCHIVED" ? <div><dt>Sign-in details</dt><dd>Account closed</dd></div> : <>
          <div><dt>Email</dt><dd>{account.email} · {account.emailVerifiedAt ? "Verified " + day(account.emailVerifiedAt) : "Unverified"}</dd></div>
          <div><dt>Mobile</dt><dd>{account.jobsPhone ?? "Not recorded"} · {account.jobsPhoneVerifiedAt ? "Verified " + day(account.jobsPhoneVerifiedAt) : "Unverified"}</dd></div>
        </>}
      </dl>{account.status === "ACTIVE" && <AdminNavLink href="/sites/jobs/reset-password">Participant PIN recovery</AdminNavLink>}</>}
      {realm === "jobs" && account && data.history && <AccountLifecyclePanel directory="participant" targetId={participantId} account={account}
        canManage={data.canManageAccount} history={data.history} historyHref={historyAfter => href(view, { participantId, historyAfter, setup, search, cursor: after })}/>}
      <h2>Registration consent</h2><dl className="nj-data-list">
        <div><dt>Registration notice</dt><dd>{consent.noticeVersion ? "Version " + consent.noticeVersion : "No acknowledgement recorded"}</dd></div>
        <div><dt>Terms and privacy</dt><dd>{consent.acceptance ? <>Accepted {day(consent.acceptance.acceptedAt)} UTC<br/>{consent.acceptance.termsVersion}<br/>{consent.acceptance.privacyVersion}</> : "No acceptance recorded"}</dd></div>
      </dl>
      {data.enrollments && <><h2>Onboarding</h2><p>Profile setup · {data.profileComplete ? "Complete" : "Incomplete"}</p>
        {data.aboutYou && <p>Current situation · {label(data.aboutYou)}</p>}
        {data.enrollments.length ? <ul>{data.enrollments.map(row => <li key={row.reference}><Link href={href("onboarding", { reference: row.reference })}>{row.application.area.version.title}</Link>
          {" · "}{label(row.status)} · Readiness {label(row.readinessStatus)}</li>)}</ul> : <p>No opportunity onboarding has started.</p>}
        {data.moreEnrollments && <Link href={href("onboarding", { search: participant.name })}>View more onboarding records</Link>}</>}
      {data.assignments && <><h2>Opportunity assignments</h2>{data.assignments.length ? <ul>{data.assignments.map(row => <li key={row.id}>
        <Link href={href("worker-detail", { assignmentId: row.id })}>{row.version.title}</Link>{" · "}{label(row.status)}</li>)}</ul> : <p>No assignments recorded.</p>}
        {data.moreAssignments && <Link href={href("active-workforce", { search: participant.name })}>View workforce directory</Link>}</>}
    </section>;
  }
  const isStaff = view === "staff-access";
  const searchForm = <Form method="get" action={base} className="nj-filters"><HiddenField name="view" value={view}/>
    {setup && <HiddenField name="setup" value={setup}/>}
    {Object.entries(scope).map(([key, value]) => value && <HiddenField key={key} name={key} value={value}/>)}
    <TextField name="search" maxLength={120} defaultValue={search} label={isStaff ? "Staff name" : "Name or participant ID"}/>
    <Button type="submit">Search</Button>{search && <Link href={href(view, { setup })}>Clear search</Link>}</Form>;
  const nextPage = (cursor: string | null) => (realm !== "jobs" || after || cursor) && <nav aria-label="Directory pages">
    {after && <Link href={href(view, { setup, search })}>First page</Link>}{" "}{cursor && <Link href={href(view, { setup, search, cursor })}>Next page</Link>}</nav>;
  const empty = (message: string) => realm === "jobs" ? <DirectoryEmpty>{message}</DirectoryEmpty> : <p>{message}</p>;
  if (isStaff) {
    const appointmentId = field("appointmentId");
    if (appointmentId) {
      const detail = await staffRoleManagement.detail(userId, appointmentId, field("historyAfter"));
      const fields = { realm, appointmentId, expected: detail.expected };
      const removable = detail.assigned.filter(r => r.key.startsWith("nicejobs-") && r.key !== "nicejobs-director");
      return <section className="nj-workspace"><AdminNavLink back href={href(view,{})}>Back to staff appointments</AdminNavLink><h1>{detail.displayName}</h1><p>Career Hub access · {detail.status}</p>
        {realm === "jobs" && <AccountLifecyclePanel directory="staff" targetId={appointmentId} account={detail.account}
          canManage history={detail.history} historyHref={historyAfter => href(view, { appointmentId, historyAfter })}/>}
        <h2>Assigned roles</h2><ul>{detail.assigned.map(r => <li key={r.id}>{r.name}</li>)}</ul>
        {detail.account.status === "ACTIVE" && <>
        {detail.status === "ACTIVE" && detail.choices.length > 0 && <StaffAccessForm {...fields} operation="GRANT" label="Assign role" roles={detail.choices}/>}
        {detail.status === "ACTIVE" && removable.length > 0 && <StaffAccessForm {...fields} operation="REMOVE" label="Remove role" roles={removable}/>}
        <StaffAccessForm {...fields} operation={detail.status === "ACTIVE" ? "SUSPEND" : "REACTIVATE"} label={detail.status === "ACTIVE" ? "Suspend access and revoke sessions" : "Reactivate access"}/></>}
        <h2>Active sessions</h2>{detail.sessions.length ? <><ul>{detail.sessions.map((s,i) => <li key={i}>Signed in {s.createdAt.toISOString()} · Expires {s.expiresAt.toISOString()}</li>)}</ul><StaffAccessForm {...fields} operation="REVOKE" label="Revoke active sessions"/></> : <p>No active sessions.</p>}</section>;
    }
    const data = await service.staff(userId, { ...scope, search, after });
    const rows = data.records.map(row => {
      const access = row.memberships.map(m => [label(m.status), ...(m.roles ?? [])].join(" · ")).join(" / ");
      const status = label(row.status);
      return {
        key: row.id,
        sortValues: [row.name, row.designation, row.status, row.startDate.toISOString(), access],
        cells: [
          row.name, row.designation,
          realm === "jobs" ? <span className="nj-admin-result" data-result={row.status}>{status}</span> : status,
          day(row.startDate) + (row.endDate ? " – " + day(row.endDate) : " onwards"),
          <div key={row.id}>{access}
            {row.canManageAccess && <p><Link href={href(view, { appointmentId: row.id })}>Manage staff access</Link></p>}
            {row.inviteUserId && <JobForm realm={realm} operation="invite-appointed-director" id={row.inviteUserId} confirm label="Send activation invitation"/>}
          </div>,
        ],
      };
    });
    return <section className="nj-workspace nj-admin-directory"><h1>Staff appointments and access</h1>
      <p>NICEJOBS brand appointments for staff with a Career Hub membership.</p>{searchForm}
      {rows.length ? <DirectoryTable realm={realm} label="Staff appointments" className="nj-table"
        columns={["Name", "Appointment", "Appointment status", "Dates (UTC)", "Career Hub access"]} rows={rows}/>
        : empty("No matching staff appointments.")}
      {nextPage(data.next)}</section>;
  }
  const data = await service.list(userId, { ...scope, search, after, setup });
  const columns = ["Name", "Participant ID", "Registration date (UTC)"];
  const showAccountStatus = realm === "jobs" && data.canReadAccount;
  if (showAccountStatus) columns.push("Account status");
  if (data.canReadSetup) columns.push("Profile setup");
  return <section className="nj-workspace nj-admin-directory"><h1>Registered participants</h1>
    {realm === "jobs" && <p>{setup ? "Participants who registered and still need to submit their About You profile." : "Find a participant to review their account, consent and onboarding progress."}</p>}
    {data.canReadSetup && <AdminTabNav className="nj-tabs" aria-label="Filter by profile setup">
      <Link href={href(view, { search })} aria-current={!setup ? "page" : undefined}>All registrations</Link>
      <Link href={href(view, { setup: "incomplete", search })} aria-current={setup ? "page" : undefined}>Incomplete profiles</Link>
    </AdminTabNav>}
    {searchForm}{data.records.length ? <DirectoryTable realm={realm} showSortMenu label={setup ? "Incomplete profiles" : "Registered participants"} className="nj-table" columns={columns}
      rows={data.records.map(row => {
        const status = [
          ...(showAccountStatus && row.status ? [accountStatusLabels[row.status]] : []),
          ...(row.profileComplete === null ? [] : [row.profileComplete ? "Complete" : "Incomplete"]),
        ];
        return { key: row.id, sortValues: [row.name, row.niceJobsId ?? "Pending", row.registeredAt, ...status], cells: [
          <Link key={row.id} href={href(view, { participantId: row.id, setup, search, cursor: after })}>{row.name}</Link>,
          row.niceJobsId ?? "Pending", day(row.registeredAt), ...status,
        ] };
      })}/> : empty(setup ? (search ? "No incomplete profiles match your search." : "No incomplete profiles found.") : "No matching registrations.")}
    {nextPage(data.next)}</section>;
}
