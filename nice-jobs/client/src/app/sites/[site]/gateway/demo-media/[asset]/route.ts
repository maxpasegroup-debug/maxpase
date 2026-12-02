import { byteRangeResponse } from "@server/http/byte-range";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { allowDemo, demoCookie } from "@server/services/demo/access";

export async function GET(request: NextRequest, { params }: { params: Promise<{ site: string; asset: string }> }) {
  const { site, asset } = await params;
  if (site !== "jobs" || !allowDemo(request.headers.get("host")) || !["welcome.mp4", "welcome.vtt"].includes(asset)) {
    return new Response(null, { status: 404 });
  }
  const { readDemoSession, demoServerDirectory } = await import("@server/services/demo/storage");
  if (!readDemoSession(request.cookies.get(demoCookie)?.value)) return new Response(null, { status: 404 });
  const bytes = await readFile(join(demoServerDirectory(), "../seed-data/nicejobs/media", asset));
  const headers = new Headers({ "Content-Type": asset.endsWith(".vtt") ? "text/vtt; charset=utf-8" : "video/mp4", "Cache-Control": "private, no-store" });
  return byteRangeResponse(bytes, headers, request.headers.get("range"));
}
