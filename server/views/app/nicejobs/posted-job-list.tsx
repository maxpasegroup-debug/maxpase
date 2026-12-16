import { ArrowRight } from "lucide-react";
import { Link } from "@client/components/ui/navigation";
import { canApplyToRole, levelRequirementLabel } from "@client/lib/job-level-requirement";
import { participantWorkspaceHref } from "@client/lib/job-application-navigation";
import type { MissionOpening } from "@server/services/nicejobs/participant-journey-read";
import styles from "@client/app/app/nicejobs/demo-level.module.css";

export function PostedJobList({ base, openings }: {
  base: string; openings: MissionOpening[];
}) {
  return <ul className={styles.rows}>{openings.map(({ versionId, title, company, role }) => {
    const eligible = role && canApplyToRole(role);
    const params = role && !eligible ? new URLSearchParams({view: "journey-map"})
      : new URLSearchParams({view: role ? "apply" : "opportunity-details", versionId, ...(role && {postingRoleId: role.id})});
    return <li key={versionId + (role?.id ?? "")}><Link href={participantWorkspaceHref(base, params)}>
      <span><strong>{title}</strong><small>{company}{role && " · " + levelRequirementLabel(role.minimumCompletedLevels)}</small></span>
      <span>{eligible ? "Apply" : role ? "View my journey" : "View job"}</span><ArrowRight size={15} aria-hidden="true"/>
    </Link></li>;
  })}</ul>;
}
