import { ProgrammeVacancies } from "@server/views/app/nicejobs/programme-vacancies";
import type { ReactNode } from "react";
import { getAuthorizedPortalSession } from "@server/services/portals/session";
import { databaseUnreachable } from "@server/models/database-errors";
import { requestPortal } from "@server/services/portals/request";
import { JobsLanding } from "../../jobs-ui/landing";
import { AccountDrawer } from "../../jobs-ui/account-drawer";

export default async function LandingLayout({ children, params }: {
  children: ReactNode;
  params: Promise<{ site: string }>;
}) {
  const { site, paths } = await requestPortal((await params).site);
  const authorized = await getAuthorizedPortalSession(site).catch(error => {
    if (databaseUnreachable(error)) return null;
    throw error;
  });
  const name = authorized?.access.displayName ?? null;
  return <AccountDrawer home={paths.home} signup={paths.signup} landing={<JobsLanding paths={paths} name={name} vacancies={site.id === "jobs" && <ProgrammeVacancies heading="h3"/>} />}>
    {children}
  </AccountDrawer>;
}
