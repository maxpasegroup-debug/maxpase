import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";
import { getAuthorizedPortalSession, getLegacyJobsAdmin } from "@server/services/portals/session";
import { consumeSecurityBudget, securityKey } from "@server/services/security/rate-limit";
import { BossWorkspace } from "@server/views/app/nicejobs/boss-workspace";
import { AdminWorkspaceLoading } from "@client/app/app/nicejobs/admin-workspace-state";
import { JobsPhoneAuthForm } from "../phone-auth-form";
import { isJobTrainingView, jobTrainingRedirect, niceJobsAdminWorkspaceHref, niceJobsControlGroup, niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";

export async function AdminEntry({ params, searchParams }: { params: Promise<{ site: string; workspace?: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { site: siteId, workspace } = await params;
  const { site, paths } = await requestPortal(siteId);
  if (workspace && !niceJobsControlGroup(workspace) && !isJobTrainingView(workspace)) notFound();
  const search = await searchParams;
  const query = workspace ? { ...search, view: workspace } : search;
  const authorized = await getAuthorizedPortalSession(site, false, "admin");
  if (!authorized) {
    if (await getLegacyJobsAdmin(site)) {
      const target = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) if (typeof value === "string") target.set(key, value);
      redirect(paths.admin + "/session?" + target);
    }
    return <JobsPhoneAuthForm paths={paths} admin/>;
  }
  if (typeof query.view === "string" && isJobTrainingView(query.view))
    redirect(jobTrainingRedirect(paths.admin, query.view, query));
  // Programme and candidate references cannot identify a job. Only carry the admin scope forward.
  if (query.view === "applications" || query.view === "programme-admissions" || query.view === "admissions")
    redirect(niceJobsControlHref(paths.admin, "templates", query));
  if (query.view === "programme-management" || query.view === "job-setup") {
    const postings = niceJobsControlHref(paths.admin, "templates", query);
    if (query.view === "job-setup" && query.arrange !== "1") redirect(postings);
    if (query.section === "versions" && query.arrange !== "1") {
      redirect(postings + "&section=versions" + (typeof query.after === "string" ? "&after=" + encodeURIComponent(query.after) : ""));
    }
    redirect(postings + "&section=levels");
  }
  if (query.view && (typeof query.view !== "string" || !niceJobsControlGroup(query.view))) {
    redirect(paths.admin);
  }
  if (!workspace && typeof query.view === "string" && niceJobsControlGroup(query.view)) {
    redirect(niceJobsAdminWorkspaceHref(paths.admin, query.view, query));
  }
  const { session, access } = authorized;
  await consumeSecurityBudget(securityKey("authenticated", session.userId), 300, 60);
  return <div className="portal-workspace portal-jobs"><Suspense fallback={<AdminWorkspaceLoading/>}>
    <BossWorkspace accountName={access.displayName} accountEmail={session.email} accountRole={access.directorAppointment ? "Director" : "Group executive"}
      homeHref={paths.admin} userId={session.userId} realm="jobs" base={paths.admin} query={query}/>
  </Suspense></div>;
}
