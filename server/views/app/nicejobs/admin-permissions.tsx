import { RailwayApproval } from "@client/app/app/nicejobs/railway-approval";
import { railwaySettings } from "@server/services/auth/railway-approval";
import { getAuthorizedPortalSession } from "@server/services/portals/session";
import { siteById } from "@server/services/portals/sites";
import { StaffAccessForm } from "@client/app/app/nicejobs/staff-access-form";
import styles from "@client/app/app/nicejobs/admin-people.module.css";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { niceJobsCompanyPermissions } from "@server/services/authorization/registry";
import { adminPermissions } from "@server/services/nicejobs/admin-permissions";

const byArea = new Map<string, typeof niceJobsCompanyPermissions>();
for (const permission of niceJobsCompanyPermissions) {
  const area = permission.key.split(".")[1];
  const group = byArea.get(area) ?? [];
  group.push(permission);
  byArea.set(area, group);
}
const areas = [...byArea].sort(([a], [b]) => a.localeCompare(b, "en"));
const areaNames: Record<string, string> = { job: "Job postings", ojt: "On-the-job training", pip: "Improvement plans", finance: "Finance" };

export async function AdminPermissions({ userId, realm, notice }: { userId: string; realm: string; notice?: string }) {
  const identity = realm === "jobs" && railwaySettings() ? await getAuthorizedPortalSession(siteById("jobs")!, false, "admin") : null;
  const { company, accounts, railway } = await adminPermissions.read(userId,
    identity?.session.userId === userId ? identity.session.sessionId : undefined);
  return <div className={styles.page}>
    <header className={styles.header}><h1>Admin permissions</h1>
      <p>Manage NICEJOBS access across the business areas of {company}.</p></header>
    {!accounts.length && <section className={styles.panel}><p>No administrator appointments are available to you.</p></section>}
    {accounts.map(account => {
      const full = account.approved.length === niceJobsCompanyPermissions.length;
      const career = new Set(account.careerKeys);
      const approved = new Set(account.approved);
      const fields = { realm, membershipId: account.id, expected: account.expected };
      return <section className={styles.panel} key={account.id}>
        <header><h2>{account.name}</h2>{account.email && <p>{account.email}</p>}</header>
        <dl className={styles.facts}><div><dt>Appointment</dt><dd>{account.active ? "Active" : "Inactive"}</dd></div>
          <div><dt>Company-wide NICEJOBS grant</dt><dd>{full ? "All permissions" : approved.size ? "Partial" : account.hasGrant ? "Inactive" : "None"}</dd></div></dl>
        {account.canChange && account.active && !full && <StaffAccessForm {...fields} operation="GRANT_COMPANY" label="Grant all NICEJOBS permissions"/>}
        {account.canChange && account.hasGrant && <StaffAccessForm {...fields} operation="REVOKE_COMPANY" label="Revoke company access"/>}
        {realm === "jobs" && railway?.membershipId === account.id && (railway.configured
          ? <RailwayApproval verified={railway.verified} notice={notice}/>
          : <p>One-time approval is available for this account once the Railway sign-in connection is configured.</p>)}
        {!account.canChange && railway?.membershipId !== account.id && <p>A separate manager with company-wide delegation authority can change this access.</p>}
        <NativeDisclosure title="Permissions by area">
          {areas.map(([area, permissions]) => <NativeDisclosure key={area} title={areaNames[area] ?? area.charAt(0).toUpperCase() + area.slice(1)}>
            <table className={styles.permissions}><caption className="sr-only">{areaNames[area] ?? area} permissions</caption>
              <thead><tr><th scope="col">Permission</th><th scope="col">Career Hub role</th><th scope="col">Company grant</th></tr></thead>
              <tbody>{permissions.map(({ key }) => <tr key={key}><th scope="row">{key.split(".").slice(2).join(" ")}</th>
                <td>{career.has(key) ? "Granted" : "None"}</td><td>{approved.has(key) ? "Granted" : "None"}</td></tr>)}</tbody>
            </table></NativeDisclosure>)}
        </NativeDisclosure>
      </section>;
    })}
  </div>;
}
