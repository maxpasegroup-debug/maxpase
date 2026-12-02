import { describe, expect, it } from "vitest";
import { creditedPlaybackSeconds, isValidPublishedIntroduction, playbackCompletionAllowed } from "@server/services/nicejobs/intro-media-rules";

describe("NICEJOBS introduction publication and completion gates", () => {
  it("accepts published audio and video with a valid thumbnail and bounded duration", () => {
    for (const mediaType of ["AUDIO", "VIDEO"]) expect(isValidPublishedIntroduction({ published: true, publishedMediaType: mediaType, publishedDurationSeconds: 45 }, mediaType, "IMAGE")).toBe(true);
  });
  it("keeps an already-published legacy video available during migration without a thumbnail", () => {
    expect(isValidPublishedIntroduction({ published: true, publishedMediaType: "VIDEO", publishedDurationSeconds: 60 }, "VIDEO", null)).toBe(true);
    expect(isValidPublishedIntroduction({ published: true, publishedMediaType: "AUDIO", publishedDurationSeconds: 60 }, "AUDIO", null)).toBe(false);
  });
  it("hides unpublished, incomplete, mismatched, and invalid-duration introductions", () => {
    expect(isValidPublishedIntroduction({ published: false, publishedMediaType: "VIDEO", publishedDurationSeconds: 45 }, "VIDEO", "IMAGE")).toBe(false);
    expect(isValidPublishedIntroduction({ published: true, publishedMediaType: "AUDIO", publishedDurationSeconds: 45 }, "VIDEO", "IMAGE")).toBe(false);
    expect(isValidPublishedIntroduction({ published: true, publishedMediaType: "AUDIO", publishedDurationSeconds: 45 }, "AUDIO", null)).toBe(false);
    expect(isValidPublishedIntroduction({ published: true, publishedMediaType: "AUDIO", publishedDurationSeconds: 1801 }, "AUDIO", "IMAGE")).toBe(false);
  });
  it("credits only plausible forward playback and rejects seeks or long heartbeat gaps", () => {
    expect(creditedPlaybackSeconds(4, 4)).toBe(4);
    expect(creditedPlaybackSeconds(4, 8)).toBe(8);
    expect(creditedPlaybackSeconds(4, 20)).toBe(0);
    expect(creditedPlaybackSeconds(4, -1)).toBe(0);
    expect(creditedPlaybackSeconds(24, 24)).toBe(0);
  });
  it("retains elapsed seconds across slightly early playback heartbeats", () => {
    let position = 0, credited = 0;
    for (const next of [3.95, 7.94, 11.93, 15.92]) {
      credited += creditedPlaybackSeconds(4, next - position, position);
      position = next;
    }
    expect(credited).toBe(15);
  });
  it("recognizes the end position independently of speed and seeking", () => {
    expect(playbackCompletionAllowed(60, 58)).toBe(true);
    expect(playbackCompletionAllowed(60, 60)).toBe(true);
    expect(playbackCompletionAllowed(60, 57)).toBe(false);
  });
});

