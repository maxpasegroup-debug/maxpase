import { uploadContent } from "@server/services/nicejobs/content-handler";
export async function POST(request: Request, context: { params: Promise<{ site: string }> }) { return (await context.params).site === "jobs" ? uploadContent(request, true) : new Response("Not found", { status: 404 }); }
