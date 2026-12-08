import type { PrismaClient } from "@prisma/client";
import { expect, it, vi } from "vitest";
import { createNiceJobsIntroMedia } from "@server/services/nicejobs/intro-media";
import { bundledAudioId, bundledCoverId } from "@server/services/nicejobs/bundled-introductions";

it("lists seeded languages with one scoped catalog query and checks just the chosen recording at session start", async () => {
  const published = { publishedAt: new Date(), publishedMediaType: "AUDIO", publishedDurationSeconds: 127, publishedThumbnailFileId: bundledCoverId };
  const english = { ...published, languageCode: "en", languageName: "English", publishedMediaFileId: bundledAudioId("en", 2) };
  const kannada = { ...published, languageCode: "kn", languageName: "Kannada", publishedMediaFileId: bundledAudioId("kn", 1), publishedAt: null };
  const db = {
    organization: { findUnique: vi.fn().mockResolvedValue({ id: "division", parent: { id: "company", slug: "aira-skill-city" } }) },
    niceJobsPortalIntroduction: { findMany: vi.fn().mockResolvedValue([english, kannada]), findFirst: vi.fn().mockResolvedValue({ id: "english" }), findUnique: vi.fn().mockImplementation(({ where }) => where.companyId_languageCode.languageCode === "en" ? english : where.companyId_languageCode.languageCode === "kn" ? kannada : null) },
    niceJobsContentFile: { findMany: vi.fn(), findFirst: vi.fn() },
    niceJobsIntroPlaybackSession: { create: vi.fn().mockResolvedValue({ id: "session", durationSeconds: 127, mediaFileId: english.publishedMediaFileId }) }
  };
  const service = createNiceJobsIntroMedia(db as unknown as PrismaClient);
  const catalog = await service.publicCatalog();
  expect(catalog.items.map(item => item.languageCode)).toEqual(["en"]);
  expect(catalog.languages.map(language => language.available)).toEqual([true, false]);
  expect(db.organization.findUnique).toHaveBeenCalledTimes(1);
  expect(db.niceJobsContentFile.findMany).not.toHaveBeenCalled();
  await service.startSession("en");
  expect(db.niceJobsPortalIntroduction.findMany).toHaveBeenCalledTimes(1);
  expect(db.niceJobsPortalIntroduction.findUnique).toHaveBeenCalledWith({ where: { companyId_languageCode: { companyId: "company", languageCode: "en" } } });
  for (const code of ["kn", "ta"]) {
    expect(await service.publicFile(code, "media")).toBeNull();
    await expect(service.startSession(code)).rejects.toThrow("Published introduction unavailable");
  }
  expect(db.niceJobsIntroPlaybackSession.create).toHaveBeenCalledOnce();
});

it.each([true, false])("opens the five packaged recordings on a fresh catalog (company exists: %s)", async companyExists => {
  const db = {
    organization: { findUnique: vi.fn().mockResolvedValue(companyExists ? { id: "division", parent: { id: "company", slug: "aira-skill-city" } } : null) },
    niceJobsPortalIntroduction: { findMany: vi.fn().mockResolvedValue([]), findUnique: vi.fn().mockResolvedValue(null), findFirst: vi.fn().mockResolvedValue(null) },
    niceJobsIntroPlaybackSession: { create: vi.fn().mockImplementation(({ data }) => data) }
  };
  const service = createNiceJobsIntroMedia(db as unknown as PrismaClient);
  const { items } = await service.publicCatalog();
  expect(items.map(item => item.languageCode).sort()).toEqual(["en", "hi", "kn", "ml", "ta"]);
  for (const item of items) {
    const media = await service.publicFile(item.languageCode, "media");
    expect(media?.file.mime).toBe(item.languageCode === "en" ? "video/mp4" : "audio/mpeg");
    expect(media?.bytes.length).toBeGreaterThan(0);
    const { introduction, durationSeconds } = await service.startSession(item.languageCode);
    expect({ ...introduction, durationSeconds }).toEqual(item);
  }
  expect(db.niceJobsIntroPlaybackSession.create).toHaveBeenCalledTimes(5);
});

it("plays a bundled introduction locally during a PostgreSQL outage and returns to the configured catalog after recovery", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const unavailable = Object.assign(new Error("Database connection closed"), { code: "P1017" });
    const db = {
      organization: { findUnique: vi.fn().mockRejectedValueOnce(unavailable)
        .mockResolvedValue({ id: "division", parent: { id: "company", slug: "aira-skill-city" } }) },
      niceJobsPortalIntroduction: {
        findMany: vi.fn().mockResolvedValue([{ languageCode: "kn", languageName: "Kannada", publishedAt: null }]),
        findUnique: vi.fn().mockResolvedValue({ publishedAt: null }),
      },
      niceJobsIntroPlaybackSession: { create: vi.fn() },
    };
    const service = createNiceJobsIntroMedia(db as unknown as PrismaClient, new Map());
    expect((await service.publicCatalog()).items).toHaveLength(5);
    const session = await service.startSession("kn");
    const skipped = await service.startSession("kn");
    expect(await service.playbackHeartbeat(skipped.token, "SKIPPED", 0)).toMatchObject({ complete: true, skipped: true });
    expect(await service.playbackHeartbeat(skipped.token, "ENDED", 19)).toMatchObject({ complete: true, skipped: true });
    expect(db.organization.findUnique).toHaveBeenCalledTimes(1);
    expect(db.niceJobsIntroPlaybackSession.create).not.toHaveBeenCalled();
    expect(await service.playbackHeartbeat(session.token, "ENDED", 19)).toMatchObject({ complete: false, partialPlayback: true });
    for (const position of [4, 8, 12, 16]) {
      vi.setSystemTime(Date.now() + 4000);
      await service.playbackHeartbeat(session.token, "PLAYING", position);
    }
    expect((await service.publicCatalog()).items).toHaveLength(0);
    await expect(service.startSession("kn")).rejects.toThrow("Published introduction unavailable");
    expect(await service.publicFile("kn", "media")).toBeNull();
    expect((await service.publicFile("kn", "media", session.token))?.bytes.length).toBeGreaterThan(0);
    vi.setSystemTime(Date.now() + 3000);
    expect(await service.playbackHeartbeat(session.token, "ENDED", 19)).toMatchObject({ complete: true, languageCode: "kn" });
    vi.setSystemTime(Date.now() + 31 * 60_000);
    expect((await service.playbackHeartbeat(session.token, "ENDED", 19)).complete).toBe(false);
  } finally { vi.useRealTimers(); }
});

it("propagates scope errors and keeps deployment playback database-backed during an outage", async () => {
  const scopeError = new Error("Scope unavailable");
  const outage = Object.assign(new Error("Unreachable database"), { code: "P1001" });
  const db = { organization: { findUnique: vi.fn().mockRejectedValueOnce(scopeError).mockRejectedValueOnce(outage) } };
  const client = db as unknown as PrismaClient;
  await expect(createNiceJobsIntroMedia(client, new Map()).publicCatalog()).rejects.toBe(scopeError);
  await expect(createNiceJobsIntroMedia(client).publicCatalog()).rejects.toBe(outage);
});

it("uses the bundled catalog when local development cannot resolve the PostgreSQL host", async () => {
  const dns = Object.assign(new Error("An error occurred during DNS resolution"), { name: "PrismaClientInitializationError" });
  const db = { organization: { findUnique: vi.fn().mockRejectedValue(dns) } };
  const media = createNiceJobsIntroMedia(db as unknown as PrismaClient, new Map());
  expect((await media.publicCatalog()).items).toHaveLength(5);
});
