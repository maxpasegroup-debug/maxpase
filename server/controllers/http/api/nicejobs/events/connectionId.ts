import { niceJobsSourceService } from "@server/services/nicejobs/source-events";
import { consumeSecurityBudget, RateLimitError } from "@server/services/security/rate-limit";
import { AccessError } from "@server/services/authorization/engine";
import { ZodError } from "zod";

function rejected(status = 400) {
  return Response.json({ error: "Event rejected" }, { status });
}

export async function POST(request: Request, { params }: { params: Promise<{ connectionId: string }> }) {
  const { connectionId } = await params;
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(connectionId) || !request.headers.get("content-type")?.startsWith("application/json") || Number(request.headers.get("content-length") ?? 0) > 16384) return rejected();
  try {
    await consumeSecurityBudget("nicejobs:source:" + connectionId, 120, 60);
    const reader = request.body?.getReader();
    if (!reader) return rejected();
    const chunks: Uint8Array[] = []; let bytes = 0;
    while (true) {
      const part = await reader.read(); if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > 16384) { await reader.cancel(); return rejected(); }
      chunks.push(part.value);
    }
    await niceJobsSourceService.ingest(connectionId, Buffer.concat(chunks).toString("utf8"), request.headers.get("x-nicejobs-timestamp") ?? "", request.headers.get("x-nicejobs-signature") ?? "");
    return Response.json({ accepted: true }, { status: 202 });
  } catch (error) {
    if (error instanceof RateLimitError) return rejected(429);
    if (error instanceof AccessError || error instanceof SyntaxError || error instanceof ZodError) return rejected();
    return Response.json({ error: "Event service temporarily unavailable" }, { status: 503 });
  }
}
