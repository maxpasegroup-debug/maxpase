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

// Stored maps can contain empty chapters or a posting code that predates role-specific jobs.
export function orderedJourneyJobs(placements: readonly (string | null)[], available: readonly string[]) {
  const keys = new Set(available);
  const firstRole = new Map<string, string>();
  for (const key of keys) {
    const code = key.split("/")[0];
    if (!firstRole.has(code)) firstRole.set(code, key);
  }
  const ordered = new Set<string>();
  for (const saved of placements) {
    const key = saved && (keys.has(saved) ? saved : firstRole.get(saved));
    if (key) ordered.add(key);
  }
  for (const key of keys) ordered.add(key);
  return [...ordered];
}
