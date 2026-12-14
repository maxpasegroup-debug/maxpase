// A company posting may have several roles. The template code and role ID both survive republication.
export function journeyJobKey(code: string, roleId?: string | null) {
  return roleId ? code + "/" + roleId : code;
}

export const initialJourneyJobs: (string | null)[] = [null, "JOB-001", "JOB-DCM", null, null];

export function moveJourneyJob(current: (string | null)[], target: number, job: string | null) {
  const next = [...current];
  const source = job ? current.indexOf(job) : -1;
  if (source !== -1) next[source] = current[target];
  next[target] = job;
  return next;
}
