import { downloadContent } from "@server/services/nicejobs/content-handler";
export async function GET(request: Request, context: { params: Promise<{ site: string; versionId: string }> }) { const p = await context.params; return p.site === "jobs" ? downloadContent(request, p.versionId, true) : new Response("Not found", { status: 404 }); }
