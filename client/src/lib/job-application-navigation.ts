// An application for a specific posting has its own route in both portal URL formats.
export function selectedJobPath(base: string, params: URLSearchParams) {
  const version = params.get("versionId");
  const role = params.get("postingRoleId");
  if ((base !== "/gateway" && base !== "/sites/jobs/gateway") || params.get("view") !== "apply"
    || !version || !/^[\w-]{1,200}$/.test(version) || (role && !/^[\w-]{1,200}$/.test(role))
    || ["view", "versionId", "postingRoleId"].some(key => params.getAll(key).length > 1)
    || params.has("reference") || params.get("control") === "boss" || params.get("management") === "true") return null;

  const rest = new URLSearchParams(params);
  for (const key of ["view", "versionId", "postingRoleId", "_rsc"]) rest.delete(key);
  return base + "/apply/" + version + (role ? "/" + role : "") + (rest.size ? "?" + rest : "");
}

export function participantWorkspaceHref(base: string, params: URLSearchParams) {
  return selectedJobPath(base, params) ?? base + "?" + params;
}
