import styles from "@client/app/app/nicejobs/admin-people.module.css";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { niceJobsPlatformPermissions } from "@server/services/authorization/registry";
import { adminPermissions } from "@server/services/nicejobs/admin-permissions";

const byArea = new Map<string, typeof niceJobsPlatformPermissions>();
for (const permission of niceJobsPlatformPermissions) {
  const area = permission.key.split(".")[1];
  const group = byArea.get(area) ?? [];
  group.push(permission);
  byArea.set(area, group);
}
const areas = [...byArea].sort(([a], [b]) => a.localeCompare(b, "en"));
const areaNames: Record<string, string> = { job: "Job postings", ojt: "On-the-job training", pip: "Improvement plans", finance: "Finance" };

export async function AdminPermissions({ userId }: { userId: string }) {
  const owner = await adminPermissions.read(userId);
  const granted = new Set(owner?.keys);
  return <div className={styles.page}>
    <header className={styles.header}><h1>Admin permissions</h1></header>
    {owner ? <section className={styles.panel}>
      <h2>NICEJOBS Owner</h2><p>{owner.name} · {owner.email}</p>
      <dl className={styles.facts}>
        <div><dt>Account</dt><dd>{owner.active ? "Active" : "Inactive"}</dd></div>
        <div><dt>Platform access</dt><dd>{owner.active ? "All NICEJOBS programmes, including Finance" : "Unavailable"}</dd></div>
      </dl>
      <NativeDisclosure title="Permissions by area">
        {areas.map(([area, permissions]) => <NativeDisclosure key={area} title={areaNames[area] ?? area.charAt(0).toUpperCase() + area.slice(1)}>
          <table className={styles.permissions}><caption className="sr-only">{area} permissions</caption>
            <thead><tr><th scope="col">Permission</th><th scope="col">Owner access</th></tr></thead>
            <tbody>{permissions.map(({ key }) => <tr key={key}><th scope="row">{key.split(".").slice(2).join(" ")}</th>
              <td>{granted.has(key) ? "Granted" : "Inactive"}</td></tr>)}</tbody>
          </table></NativeDisclosure>)}
      </NativeDisclosure>
    </section> : <p>No platform owner is configured.</p>}
  </div>;
}
