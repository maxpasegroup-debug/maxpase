import { byteRangeResponse } from "@server/http/byte-range";
import { cookies } from "@server/http/context";
import { requestPortal } from "@server/services/portals/request";
import { publicIntroMedia } from "@server/services/nicejobs/local-intro-media";

export async function GET(request: Request, { params }: { params: Promise<{ site: string; languageCode: string; asset: string }> }) {
  const { site } = await requestPortal((await params).site), { languageCode, asset } = await params;
  if (site.id !== "jobs" || asset !== "media" && asset !== "thumbnail") return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const result = await publicIntroMedia(request).publicFile(languageCode, asset, (await cookies()).get("nicejobs_intro_session")?.value);
    if (!result) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    const { file, bytes } = result;
    const headers = new Headers({ "Content-Type": file.mime, "Content-Length": String(bytes.length), "Content-Disposition": "inline", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin" });
    if (asset === "media") return byteRangeResponse(bytes, headers, request.headers.get("range"));
    return new Response(new Uint8Array(bytes), { headers });
  } catch { return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}
