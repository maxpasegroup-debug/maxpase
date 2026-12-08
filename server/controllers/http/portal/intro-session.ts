import { cookies } from "@server/http/context";
import { z } from "zod";
import { requestPortal } from "@server/services/portals/request";
import { publicIntroMedia } from "@server/services/nicejobs/local-intro-media";
import { setJobsIntroCompletion } from "@server/services/auth/jobs-intro-proof";
import { config } from "@server/config";
import { AccessError } from "@server/services/authorization/engine";
import { introSessionCookie, skipJobsIntroduction } from "@server/services/nicejobs/intro-skip";

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
export async function POST(request: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site } = await requestPortal((await params).site);
  if (site.id !== "jobs") return reply({ error: "Unavailable" }, 404);
  try {
    const body = await request.json(), input = z.object({ languageCode: z.string().min(2).max(12) }).strict().parse(body);
    const started = await publicIntroMedia(request).startSession(input.languageCode);
    const response = reply({ introduction: started.introduction, durationSeconds: started.durationSeconds, mediaFileId: started.mediaFileId, canSkip: true });
    (await cookies()).set(introSessionCookie, started.token, { httpOnly: true, secure: config.AUTH_COOKIE_SECURE, sameSite: "strict", path: "/", maxAge: 30 * 60 });
    return response;
  } catch (error) {
    if (error instanceof AccessError || error instanceof z.ZodError || error instanceof SyntaxError) return reply({ error: "That introduction is not currently available." }, 404);
    return reply({ error: "We couldn’t reach the introduction service. Please try again." }, 503);
  }
}
export async function PATCH(request: Request, { params }: { params: Promise<{ site: string }> }) {
  const { site } = await requestPortal((await params).site);
  if (site.id !== "jobs") return reply({ error: "Unavailable" }, 404);
  const jar = await cookies(), token = jar.get(introSessionCookie)?.value;
  try {
    const body = await request.json();
    if (body.status === "SKIPPED") {
      await skipJobsIntroduction(z.number().finite().min(0).max(1800).parse(body.position));
      return reply({ complete: true });
    }
    if (!token) return reply({ error: "Playback session expired. Start the introduction again." }, 401);
    const result = await publicIntroMedia(request).playbackHeartbeat(token, body.status, body.position);
    if (body.status === "ABANDONED") jar.delete(introSessionCookie);
    if (result.complete && result.sessionId && result.languageCode) {
      await setJobsIntroCompletion(result.sessionId, result.languageCode, result.skipped, token.startsWith("local."));
      jar.delete(introSessionCookie);
      return reply({ complete: true });
    }
    if (body.status === "ENDED" && !result.partialPlayback) return reply({ complete: false, error: "This playback session is no longer available." }, 409);
    return reply({ complete: false });
  } catch { return reply({ error: "Playback could not be verified. Please try again." }, 400); }
}
