type Query = Record<string, string | string[] | undefined>;

export function trainingDestination(view: string, query: Query) {
  if (!["training-management", "my-onboarding", "worker-training"].includes(view)) return view;
  const enrollment = query.section === "records" || [
    "reference", "cursor", "versionId", "reviewerUserId", "status", "readinessStatus", "queue", "search",
  ].some(key => Boolean(query[key]));

  if (view === "training-management") return enrollment ? "onboarding" : view;
  return enrollment || query.divisionId ? "my-onboarding" : "training-resources";
}
