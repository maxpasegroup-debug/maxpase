import { downloadContent } from "@server/services/nicejobs/content-handler";
export async function GET(request: Request, context: { params: Promise<{ site: string; versionId: string }> }) {
  const p = await context.params;
  if (p.site !== "jobs") return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  const corporateJobFile = url.pathname.startsWith("/api/nicejobs/content/") && url.searchParams.has("jobApplication");
  return downloadContent(request, p.versionId, !corporateJobFile);
}
