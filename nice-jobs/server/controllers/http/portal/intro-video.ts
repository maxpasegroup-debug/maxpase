import { byteRangeResponse } from "@server/http/byte-range";
import { requestPortal } from "@server/services/portals/request";
import { contentFiles } from "@server/services/nicejobs/content-files";

export async function GET(request: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site } = await requestPortal((await params).site);
  if (site.id !== "jobs") return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const current = await contentFiles.publicIntroVideo();
    if (!current) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    const { file, bytes } = current;
    const headers = new Headers({ "Content-Type": file.mime, "Content-Length": String(bytes.length), "Content-Disposition": "inline", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin" });
    return byteRangeResponse(bytes, headers, request.headers.get("range"));
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
