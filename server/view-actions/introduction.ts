"use server";

import { requestPortal } from "@server/services/portals/request";
import { readPublicIntroCatalog } from "@server/services/nicejobs/public-catalog";
import { sendPlayback, submitForm } from "./submit-form";

export async function acknowledgeWelcomeIntroduction(_state: { error?: string }, form: FormData): Promise<{ error?: string }> {
  return submitForm("portal/acknowledge-introduction", form);
}

export async function introductionCatalog() {
  const { paths } = await requestPortal("jobs");
  return readPublicIntroCatalog(paths.home.startsWith("/sites/"));
}

type Recording = Awaited<ReturnType<typeof readPublicIntroCatalog>>["items"][number];
type PlaybackStatus = "PLAYING" | "PAUSED" | "ENDED" | "ABANDONED" | "SKIPPED";

export async function startIntroduction(csrf: string, languageCode: string) {
  if (typeof languageCode !== "string" || languageCode.length > 12) {
    return { ok: false, error: "Choose an available recording." } as const;
  }
  const result = await sendPlayback<{ canSkip: boolean; durationSeconds: number; introduction: Omit<Recording, "durationSeconds"> }>(
    "POST", csrf, { languageCode });
  if (!result.ok) return result;
  const { canSkip, durationSeconds, introduction } = result.data;
  return { ok: true, data: { canSkip, durationSeconds, introduction } } as const;
}

export async function updateIntroduction(csrf: string, status: PlaybackStatus, position: number) {
  if (typeof status !== "string" || !Number.isFinite(position)) return { ok: false, error: "Invalid playback progress." } as const;
  return sendPlayback<{ complete: boolean }>("PATCH", csrf, { status, position });
}
