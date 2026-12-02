import { redirect } from "next/navigation";
import { requestPortal } from "@server/services/portals/request";

export default async function AdminEntry({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { paths } = await requestPortal((await params).site);
  const query = await searchParams;
  const target = new URLSearchParams({ control: "boss" });
  for (const key of ["companyId", "divisionId", "registrationFrom", "registrationTo", "opportunity"]) {
    const value = query[key];
    if (Array.isArray(value)) value.forEach(item => target.append(key, item));
    else if (value !== undefined) target.set(key, value);
  }
  redirect(paths.gateway + "?" + target);
}
