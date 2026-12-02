import { offerDownload } from "@server/services/nicejobs/offer-download-handler";
export async function GET(request: Request, context: { params: Promise<{ site: string; reference: string }> }) {
  const params = await context.params;
  if (params.site !== "jobs") return new Response("Not found", { status: 404 });
  return offerDownload(params.reference, true, new URL(request.url).searchParams.get("format") ?? "pdf");
}
