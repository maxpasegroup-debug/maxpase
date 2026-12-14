import { Link } from "@client/components/ui/navigation";
import { canApplyToRole, levelRequirementLabel, type PostingAvailability } from "@client/lib/job-level-requirement";
import styles from "./explore-opportunities.module.css";

type Role = PostingAvailability & { id: string; title: string };

export function PostingAccessList({ roles, applyHref }: {
  roles?: Role[]; applyHref?: (roleId: string) => string;
}) {
  if (!roles?.length) return null;
  return <ul className={styles.postingAccess} aria-label="Who can apply">
    {roles.map(role => <li key={role.id}>
      <div><strong>{role.title}</strong><small>{levelRequirementLabel(role.minimumCompletedLevels)}
        {role.completedLevels !== undefined && !!role.minimumCompletedLevels && ` · You’ve completed ${role.completedLevels}`}
        {role.remaining === 0 && " · Full"}</small></div>
      {applyHref && canApplyToRole(role) && <Link href={applyHref(role.id)} aria-label={`Apply for ${role.title}`}>Apply</Link>}
    </li>)}
  </ul>;
}
