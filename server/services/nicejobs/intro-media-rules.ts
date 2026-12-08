export type IntroPublicationShape = { published: boolean; publishedMediaType: string | null; publishedDurationSeconds: number | null };
export function isValidPublishedIntroduction(intro: IntroPublicationShape, mediaType: string | null, thumbnailType: string | null): intro is IntroPublicationShape & { publishedMediaType: "AUDIO" | "VIDEO"; publishedDurationSeconds: number } {
  const thumbnailValid = intro.publishedMediaType === "VIDEO" ? thumbnailType === null || thumbnailType === "IMAGE" : thumbnailType === "IMAGE";
  return Boolean(intro.published && (intro.publishedMediaType === "AUDIO" || intro.publishedMediaType === "VIDEO") && mediaType === intro.publishedMediaType && thumbnailValid && Number.isInteger(intro.publishedDurationSeconds) && intro.publishedDurationSeconds! >= 3 && intro.publishedDurationSeconds! <= 1800);
}
export function creditedPlaybackSeconds(elapsedSeconds: number, positionAdvance: number, previousPosition = 0) {
  if (!Number.isFinite(elapsedSeconds) || !Number.isFinite(positionAdvance) || elapsedSeconds <= 0 || elapsedSeconds > 20 || positionAdvance < elapsedSeconds * 0.45 || positionAdvance > elapsedSeconds * 2.2 + 0.75) return 0;
  // Count crossed second boundaries so timer jitter does not discard a fraction on every heartbeat.
  const crossedSeconds = Math.floor(previousPosition + positionAdvance) - Math.floor(previousPosition);
  return crossedSeconds;
}
export function playbackCompletionAllowed(durationSeconds: number, positionSeconds: number) {
  return Number.isInteger(durationSeconds) && durationSeconds >= 3 && positionSeconds >= durationSeconds - 2;
}

export type PlaybackState = {
  id: string; languageCode: string; durationSeconds: number; status: string; creditedSeconds: number;
  lastPositionSeconds: number; lastHeartbeatAt: Date; expiresAt: Date; completedAt: Date | null;
};
type PlaybackUpdate = Pick<PlaybackState, "status" | "creditedSeconds" | "lastPositionSeconds" | "lastHeartbeatAt"> & { completedAt?: Date };
type Heartbeat = { complete: boolean; partialPlayback?: boolean; skipped?: boolean; sessionId?: string; languageCode?: string; update?: PlaybackUpdate };

export function advancePlayback(row: PlaybackState | null | undefined,
  status: "PLAYING" | "PAUSED" | "ENDED" | "ABANDONED" | "SKIPPED", position: number, now = new Date()): Heartbeat {
  if (!row || row.expiresAt <= now || row.status === "ABANDONED") return { complete: false };
  const terminal = status === "ENDED" || status === "SKIPPED";
  const complete = { complete: terminal, sessionId: row.id, languageCode: row.languageCode };
  if (row.completedAt) return { ...complete, skipped: row.status === "SKIPPED" };
  const elapsed = Math.max(0, (now.getTime() - row.lastHeartbeatAt.getTime()) / 1000);
  let credited = row.creditedSeconds;
  if (row.status === "PLAYING" && status !== "ABANDONED") {
    credited += creditedPlaybackSeconds(elapsed, position - row.lastPositionSeconds, row.lastPositionSeconds);
  }
  if (status === "ENDED" && (!playbackCompletionAllowed(row.durationSeconds, position) || credited < Math.max(1, Math.floor(row.durationSeconds * 0.9)))) {
    return { complete: false, partialPlayback: true };
  }
  const update = { status: status === "ENDED" ? "COMPLETED" : status, creditedSeconds: credited, lastPositionSeconds: position,
    lastHeartbeatAt: now, ...(terminal && { completedAt: now }) };
  return terminal ? { ...complete, skipped: status === "SKIPPED", update } : { complete: false, update };
}
