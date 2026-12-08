import { cookies, headers } from "@server/http/context";
import { databaseUnreachable } from "@server/models/database-errors";
import { hasJobsIntroCompletion, setJobsIntroCompletion } from "../auth/jobs-intro-proof";
import { publicIntroMedia } from "./local-intro-media";

export const introSessionCookie = "nicejobs_intro_session";

export async function skipJobsIntroduction(position: number) {
  const jar = await cookies();
  const token = jar.get(introSessionCookie)?.value;
  if (token) {
    const media = publicIntroMedia((await headers()).get("host") ?? "");
    try {
      const result = await media.playbackHeartbeat(token, "SKIPPED", position);
      if (result.complete && result.sessionId && result.languageCode) {
        await setJobsIntroCompletion(result.sessionId, result.languageCode, result.skipped, token.startsWith("local."));
        jar.delete(introSessionCookie);
        return;
      }
    } catch (error) {
      if (!databaseUnreachable(error)) throw error;
    }
    jar.delete(introSessionCookie);
  }
  // Skipping is also available before Play and after a session expires.
  if (!await hasJobsIntroCompletion()) await setJobsIntroCompletion(null, null, true);
}
