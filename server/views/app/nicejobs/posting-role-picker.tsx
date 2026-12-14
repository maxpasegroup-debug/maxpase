import { ChoiceField } from "@client/components/ui/choice-field";
import { canApplyToRole, levelRequirementLabel, type PostingAvailability } from "@client/lib/job-level-requirement";
import type { PostingRole } from "@server/services/nicejobs/admin-posting";

export function PostingRolePicker({ roles, preferred }: { roles?: (PostingRole & PostingAvailability)[]; preferred?: string }) {
  if (!roles) return null;
  const available = roles.filter(canApplyToRole);
  const selected = available.find(role => role.id === preferred) ?? (available.length === 1 ? available[0] : undefined);
  return <ChoiceField defaultValue={selected?.id} name="postingRoleId" label="Job" required placeholder="Choose a job"
    options={roles.map(role => ({ value: role.id, disabled: !canApplyToRole(role),
      label: `${role.title} · ${levelRequirementLabel(role.minimumCompletedLevels)} · ${role.remaining ? role.remaining + " open" : "Full"}` }))}/>;
}
