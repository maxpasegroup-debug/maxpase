import { notFound } from "next/navigation";
import Gateway from "@server/views/sites/[site]/gateway/page";
import { workspaceReturnKeys } from "@client/lib/workspace-navigation";

export default async function SelectedJobApplication({ params, searchParams }: {
  params: Promise<{ site: string; versionId: string; role?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { site, versionId, role } = await params;
  if (role && role.length !== 1) notFound();
  const search = await searchParams;
  const query: Record<string, string | string[] | undefined> = { view: "apply", versionId, postingRoleId: role?.[0] };
  for (const key of ["companyId", "divisionId", "search", "cursor", ...workspaceReturnKeys]) query[key] = search[key];
  return Gateway({ params: Promise.resolve({ site }), searchParams: Promise.resolve(query) });
}
