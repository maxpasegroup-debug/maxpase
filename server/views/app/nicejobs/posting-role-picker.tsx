import { ChoiceField } from "@client/components/ui/choice-field";
import type { PostingRole } from "@server/services/nicejobs/admin-posting";

export function PostingRolePicker({ roles }: { roles?: (PostingRole & { remaining: number })[] }) {
  if (!roles) return null;
  return <ChoiceField name="postingRoleId" label="Job" required placeholder="Choose a job"
    options={roles.map(role => ({ value: role.id, disabled: role.remaining === 0,
      label: `${role.title} · ${role.remaining ? role.remaining + " open" : "Full"}` }))}/>;
}
