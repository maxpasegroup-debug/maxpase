import { requestPortal } from "@server/services/portals/request";
import { publicIntroMedia } from "@server/services/nicejobs/local-intro-media";

export async function GET(request: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site } = await requestPortal((await params).site);
  if (site.id !== "jobs") return Response.json({ error: "Unavailable" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    return Response.json(await publicIntroMedia(request).publicCatalog(), { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  }
  catch { return Response.json({ error: "Introduction media unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
