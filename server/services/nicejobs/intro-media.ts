import { randomBytes, createHash, randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { databaseUnreachable } from "@server/models/database-errors";
import { AccessError } from "@server/services/authorization/engine";
import { buildAuditEventData } from "@server/services/audit/audit-service";
import { niceJobsControlPanel } from "./control-panel";
import { contentFiles, createContentFiles } from "./content-files";
import { advancePlayback, isValidPublishedIntroduction, type PlaybackState } from "./intro-media-rules";
import { bundledAsset, bundledIntroductions, bundledPublication } from "./bundled-introductions";

const bundledPublications = bundledIntroductions.map(bundledPublication);
const languageCode = z.string().trim().regex(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/).max(12);
const languageName = z.string().trim().min(2).max(60);
const mediaType = z.enum(["AUDIO", "VIDEO"]);
const draftInput = z.object({ languageCode, title: z.string().trim().min(3).max(100), mediaType, mediaFileId: z.string().uuid(), thumbnailFileId: z.string().uuid(), durationSeconds: z.number().int().min(3).max(1800) }).strict();
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export function createNiceJobsIntroMedia(client: PrismaClient = prisma, localSessions?: Map<string, PlaybackState>) {
  const publicFiles = localSessions ? createContentFiles(client, contentFiles.storage) : contentFiles;
  let retryDatabaseAfter = 0;
  async function publicScope() {
    const division = await client.organization.findUnique({ where: { slug: "aira-career-hub" }, select: { id: true, parent: { select: { id: true, slug: true } } } });
    if (!division) {
      const company = await client.organization.findUnique({ where: { slug: "aira-skill-city" }, select: { id: true } });
      if (!company) return null;
    }
    if (division?.parent?.slug !== "aira-skill-city") throw new AccessError("NICEJOBS company scope is unavailable");
    return { companyId: division.parent.id, divisionId: division.id };
  }
  type Scope = Awaited<ReturnType<typeof publicScope>>;
  async function withPublicSource<T>(read: (scope: Scope, offline: boolean) => Promise<T>): Promise<T> {
    if (!localSessions || Date.now() >= retryDatabaseAfter) {
      try { return await read(await publicScope(), false); }
      catch (error) {
        if (!localSessions || !databaseUnreachable(error)) throw error;
        retryDatabaseAfter = Date.now() + 10_000;
      }
    }
    return read(null, true);
  }
  async function scope() {
    const s = await publicScope();
    if (!s) throw new AccessError("NICEJOBS company scope is unavailable");
    return s;
  }
  async function boss(userId: string) {
    const s = await scope();
    const nav = await niceJobsControlPanel.navigation(userId, { divisionId: s.divisionId });
    if (nav.companyId !== s.companyId || !nav.groups.some(group => group.key === "reports" && group.entries.some(entry => entry.view === "boss-system"))) throw new AccessError("Boss permission required");
    await contentFiles.preflight(userId, s.divisionId);
    return s;
  }
  async function file(userId: string, s: Awaited<ReturnType<typeof scope>>, id: string, expected: "AUDIO" | "VIDEO" | "IMAGE") {
    const authorized = await contentFiles.authorize(userId, s.divisionId, id);
    if (authorized.mediaType !== expected || expected === "AUDIO" && !/^audio\//i.test(authorized.mimeType) || expected === "VIDEO" && !/^video\//i.test(authorized.mimeType) || expected === "IMAGE" && !/^image\//i.test(authorized.mimeType)) throw new AccessError(`Choose an uploaded ${expected.toLowerCase()} file`);
    return authorized;
  }
  async function listForBoss(userId: string) {
    const s = await boss(userId);
    const items = await client.niceJobsPortalIntroduction.findMany({ where: { companyId: s.companyId }, orderBy: [{ languageName: "asc" }], select: { id: true, languageCode: true, languageName: true, title: true, draftAudioFileId: true, draftAudioThumbnailFileId: true, draftAudioDurationSeconds: true, draftVideoFileId: true, draftVideoThumbnailFileId: true, draftVideoDurationSeconds: true, publishedMediaType: true, publishedMediaFileId: true, publishedThumbnailFileId: true, publishedDurationSeconds: true, publishedAt: true } });
    return { items, organizationId: s.divisionId };
  }
  async function addLanguage(userId: string, raw: unknown) {
    const s = await boss(userId), data = z.object({ code: languageCode, name: languageName }).strict().parse(raw), code = data.code.toLowerCase();
    const duplicate = await client.niceJobsPortalIntroduction.findFirst({ where: { companyId: s.companyId, OR: [{ languageCode: code }, { languageName: { equals: data.name, mode: "insensitive" } }] }, select: { id: true } });
    if (duplicate) throw new AccessError("That language or display name is already configured");
    const created = await client.niceJobsPortalIntroduction.create({ data: { id: randomUUID(), companyId: s.companyId, languageCode: code, languageName: data.name, updatedByUserId: userId } });
    await client.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, organizationId: s.companyId, action: "nicejobs.intro_language.created", entityType: "NiceJobsPortalIntroduction", entityId: created.id, result: "SUCCESS", metadata: { languageCode: code, languageName: data.name } }) });
    return created;
  }
  async function saveDraft(userId: string, raw: unknown) {
    const s = await boss(userId), data = draftInput.parse(raw), code = data.languageCode.toLowerCase();
    const [media, thumbnail, language] = await Promise.all([file(userId, s, data.mediaFileId, data.mediaType), file(userId, s, data.thumbnailFileId, "IMAGE"), client.niceJobsPortalIntroduction.findUnique({ where: { companyId_languageCode: { companyId: s.companyId, languageCode: code } } })]);
    if (!language) throw new AccessError("Add this language before preparing its introduction");
    const draft = data.mediaType === "AUDIO" ? { draftAudioFileId: media.privateHandle, draftAudioThumbnailFileId: thumbnail.privateHandle, draftAudioDurationSeconds: data.durationSeconds } : { draftVideoFileId: media.privateHandle, draftVideoThumbnailFileId: thumbnail.privateHandle, draftVideoDurationSeconds: data.durationSeconds };
    const updated = await client.niceJobsPortalIntroduction.update({ where: { id: language.id }, data: { title: data.title, ...draft, updatedByUserId: userId } });
    await client.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, organizationId: s.companyId, action: "nicejobs.intro_media.draft_saved", entityType: "NiceJobsPortalIntroduction", entityId: updated.id, result: "SUCCESS", metadata: { languageCode: code, mediaType: data.mediaType, durationSeconds: data.durationSeconds } }) });
    return updated;
  }
  async function publish(userId: string, codeRaw: string, mediaTypeRaw: unknown) {
    const s = await boss(userId), code = languageCode.parse(codeRaw).toLowerCase(), selectedType = mediaType.parse(mediaTypeRaw);
    const result = await client.$transaction(async db => {
      const row = await db.niceJobsPortalIntroduction.findUnique({ where: { companyId_languageCode: { companyId: s.companyId, languageCode: code } } });
      const draftMediaId = selectedType === "AUDIO" ? row?.draftAudioFileId : row?.draftVideoFileId;
      const draftThumbnailId = selectedType === "AUDIO" ? row?.draftAudioThumbnailFileId : row?.draftVideoThumbnailFileId;
      const draftDuration = selectedType === "AUDIO" ? row?.draftAudioDurationSeconds : row?.draftVideoDurationSeconds;
      if (!row || !draftMediaId || !draftThumbnailId || !draftDuration) throw new AccessError("Save a complete draft of the selected media type and thumbnail first");
      const [media, thumbnail] = await Promise.all([db.niceJobsContentFile.findFirst({ where: { id: draftMediaId, companyId: s.companyId, organizationId: s.divisionId } }), db.niceJobsContentFile.findFirst({ where: { id: draftThumbnailId, companyId: s.companyId, organizationId: s.divisionId } })]);
      if (!media || media.mediaType !== selectedType || !thumbnail || thumbnail.mediaType !== "IMAGE") throw new AccessError("Draft media is no longer valid");
      await Promise.all([contentFiles.readStoredFile(media.id), contentFiles.readStoredFile(thumbnail.id)]);
      const updated = await db.niceJobsPortalIntroduction.update({ where: { id: row.id }, data: { publishedMediaFileId: media.id, publishedMediaType: selectedType, publishedThumbnailFileId: thumbnail.id, publishedDurationSeconds: draftDuration, publishedAt: new Date(), updatedByUserId: userId } });
      await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, organizationId: s.companyId, action: "nicejobs.intro_media.published", entityType: "NiceJobsPortalIntroduction", entityId: row.id, result: "SUCCESS", metadata: { languageCode: code, mediaType: updated.publishedMediaType, fileId: updated.publishedMediaFileId } }) });
      return updated;
    });
    return result;
  }
  async function unpublish(userId: string, codeRaw: string) {
    const s = await boss(userId), code = languageCode.parse(codeRaw).toLowerCase();
    return client.$transaction(async db => {
      const row = await db.niceJobsPortalIntroduction.findUnique({ where: { companyId_languageCode: { companyId: s.companyId, languageCode: code } } });
      if (!row) throw new AccessError("Language not found");
      const updated = await db.niceJobsPortalIntroduction.update({ where: { id: row.id }, data: { publishedAt: null, updatedByUserId: userId } });
      await db.auditEvent.create({ data: buildAuditEventData({ actorUserId: userId, organizationId: s.companyId, action: "nicejobs.intro_media.unpublished", entityType: "NiceJobsPortalIntroduction", entityId: row.id, result: "SUCCESS", metadata: { languageCode: code } }) });
      return updated;
    });
  }
  async function publicationAsset(s: Scope, code: string, id: string | null, offline: boolean) {
    if (!id) return null;
    const bundled = bundledAsset(code, id, offline);
    if (bundled) return bundled;
    if (!s) return null;
    const file = await client.niceJobsContentFile.findFirst({
      where: { id, companyId: s.companyId, organizationId: s.divisionId }, select: { mediaType: true }
    });
    return file && { mediaType: file.mediaType, read: () => publicFiles.readStoredFile(id) };
  }
  // The packaged catalog is the first-run default. Once a company configures any
  // language, its own catalog (including deliberate unpublishing) is authoritative.
  async function publicRecording(s: Awaited<ReturnType<typeof publicScope>>, code: string) {
    const fallback = bundledPublications.find(item => item.languageCode === code);
    if (s) {
      const row = await client.niceJobsPortalIntroduction.findUnique({ where: { companyId_languageCode: { companyId: s.companyId, languageCode: code } } });
      if (row) return row.publishedAt ? { ...row, published: true } : null;
      if (!fallback || await client.niceJobsPortalIntroduction.findFirst({ where: { companyId: s.companyId }, select: { id: true } })) return null;
    }
    return fallback ? { ...fallback, published: true } : null;
  }
  async function catalogFrom(s: Scope, offline: boolean) {
    const configured = s ? await client.niceJobsPortalIntroduction.findMany({
      where: { companyId: s.companyId }, orderBy: { languageName: "asc" },
      select: { languageCode: true, languageName: true, title: true, publishedMediaType: true, publishedMediaFileId: true, publishedThumbnailFileId: true, publishedDurationSeconds: true, publishedAt: true }
    }) : [];
    const rows = configured.length ? configured.map(row => ({ ...row, published: Boolean(row.publishedAt) }))
      : bundledPublications.map(row => ({ ...row, published: true }));
    const fileIds = new Set<string>();
    const bundledTypes = new Map<string, Promise<string | null>>();
    const uploadedTypes = new Map<string, Promise<string | null>>();
    for (const row of rows) {
      if (!row.published) continue;
      for (const id of [row.publishedMediaFileId, row.publishedThumbnailFileId]) {
        if (!id) continue;
        const bundle = bundledAsset(row.languageCode, id, offline);
        if (!bundle) fileIds.add(id);
        else if (!bundledTypes.has(id)) bundledTypes.set(id, bundle.available().then(ok => ok ? bundle.mediaType : null).catch(() => null));
      }
    }
    if (s && fileIds.size) {
      const files = await client.niceJobsContentFile.findMany({
        where: { id: { in: [...fileIds] }, companyId: s.companyId, organizationId: s.divisionId },
        select: { id: true, mediaType: true, bytes: true }
      });
      for (const file of files) {
        uploadedTypes.set(file.id, contentFiles.storage.size(file.id).then(size => size === file.bytes ? file.mediaType : null).catch(() => null));
      }
    }
    const typeFor = (code: string, id: string | null) => {
      if (!id) return null;
      return (bundledAsset(code, id, offline) ? bundledTypes : uploadedTypes).get(id) ?? null;
    };
    const items = [];
    const languages = [];
    for (const row of rows) {
      const { languageCode, languageName } = row;
      const [media, thumbnail] = await Promise.all([typeFor(languageCode, row.publishedMediaFileId), typeFor(languageCode, row.publishedThumbnailFileId)]);
      const available = isValidPublishedIntroduction(row, media, thumbnail) && (!row.publishedThumbnailFileId || Boolean(thumbnail));
      languages.push({ languageCode, languageName, available });
      if (available) items.push({ languageCode, languageName, title: row.title || "Introduction to NICEJOBS", mediaType: row.publishedMediaType, durationSeconds: row.publishedDurationSeconds!, hasThumbnail: Boolean(thumbnail) });
    }
    return { items, languages };
  }
  async function readFileFrom(s: Scope, code: string, asset: "media" | "thumbnail", offline: boolean) {
    const row = await publicRecording(s, code);
    if (!row) return null;
    if (!row.publishedMediaFileId) return null;
    const [media, thumbnail] = await Promise.all([publicationAsset(s, row.languageCode, row.publishedMediaFileId, offline), publicationAsset(s, row.languageCode, row.publishedThumbnailFileId, offline)]);
    if (!media || !isValidPublishedIntroduction(row, media.mediaType, thumbnail?.mediaType ?? null) || asset === "thumbnail" && !thumbnail) return null;
    return asset === "media" ? media.read() : thumbnail!.read();
  }
  function publicCatalog() { return withPublicSource(catalogFrom); }
  function publicFile(codeRaw: string, asset: "media" | "thumbnail", token?: string) {
    const code = languageCode.parse(codeRaw).toLowerCase();
    const session = token && localSessions?.get(hash(token));
    // Keep the bytes and duration pinned to the same recording if the database reconnects mid-playback.
    if (session && session.languageCode === code && session.expiresAt > new Date()) return readFileFrom(null, code, asset, true);
    return withPublicSource((s, offline) => readFileFrom(s, code, asset, offline));
  }
  async function draftFile(userId: string, codeRaw: string, asset: "audio" | "video" | "audio-thumbnail" | "video-thumbnail") {
    const s = await boss(userId), code = languageCode.parse(codeRaw).toLowerCase();
    const row = await client.niceJobsPortalIntroduction.findUnique({ where: { companyId_languageCode: { companyId: s.companyId, languageCode: code } } });
    const audio = asset.startsWith("audio"), thumbnail = asset.endsWith("thumbnail");
    const id = thumbnail ? audio ? row?.draftAudioThumbnailFileId : row?.draftVideoThumbnailFileId : audio ? row?.draftAudioFileId : row?.draftVideoFileId;
    if (!id) return null;
    const result = await contentFiles.readStoredFile(id);
    const expected = thumbnail ? "IMAGE" : audio ? "AUDIO" : "VIDEO";
    if (result.file.companyId !== s.companyId || result.file.organizationId !== s.divisionId || result.file.mediaType !== expected) return null;
    return result;
  }
  async function startFrom(s: Scope, code: string, offline: boolean) {
    const intro = await publicRecording(s, code);
    if (!intro?.publishedMediaFileId || !intro.publishedDurationSeconds || !intro.publishedMediaType) throw new AccessError("Published introduction unavailable");
    const [media, thumbnail] = await Promise.all([publicationAsset(s, code, intro.publishedMediaFileId, offline), publicationAsset(s, code, intro.publishedThumbnailFileId, offline)]);
    if (!media || !isValidPublishedIntroduction(intro, media.mediaType, thumbnail?.mediaType ?? null)) throw new AccessError("Published introduction unavailable");
    // Check the default recording exists before its media request reads the bytes.
    for (const asset of [media, thumbnail]) {
      if (!asset) continue;
      if ("available" in asset) {
        if (!await asset.available()) throw new AccessError("Published introduction unavailable");
      } else await asset.read();
    }
    const id = randomUUID(), expiresAt = new Date(Date.now() + 30 * 60_000);
    const token = (offline ? "local." : "") + randomBytes(32).toString("base64url");
    const durationSeconds = intro.publishedDurationSeconds, mediaFileId = intro.publishedMediaFileId;
    if (offline && localSessions) {
      const now = new Date();
      for (const [key, session] of localSessions) if (session.expiresAt <= now) localSessions.delete(key);
      if (localSessions.size >= 2048) throw new Error("Local playback is at capacity");
      localSessions.set(hash(token), { id, languageCode: code, durationSeconds, expiresAt, status: "PLAYING",
        creditedSeconds: 0, lastPositionSeconds: 0, lastHeartbeatAt: now, completedAt: null });
    } else {
      await client.niceJobsIntroPlaybackSession.create({ data: { id, tokenHash: hash(token), languageCode: code, mediaFileId, durationSeconds, expiresAt } });
    }
    return {
      token, sessionId: id, durationSeconds, mediaFileId,
      introduction: { languageCode: code, languageName: intro.languageName, title: intro.title || "Introduction to NICEJOBS",
        mediaType: intro.publishedMediaType, hasThumbnail: Boolean(thumbnail) }
    };
  }
  function startSession(codeRaw: string) {
    const code = languageCode.parse(codeRaw).toLowerCase();
    return withPublicSource((s, offline) => startFrom(s, code, offline));
  }
  async function playbackHeartbeat(token: string, statusRaw: unknown, positionRaw: unknown) {
    const status = z.enum(["PLAYING", "PAUSED", "ENDED", "ABANDONED", "SKIPPED"]).parse(statusRaw), position = z.number().finite().min(0).max(1800).parse(positionRaw);
    const key = hash(token);
    if (token.startsWith("local.")) {
      const row = localSessions?.get(key);
      const { update, ...result } = advancePlayback(row, status, position);
      if (row && update) Object.assign(row, update);
      return result;
    }
    return client.$transaction(async db => {
      const row = await db.niceJobsIntroPlaybackSession.findUnique({ where: { tokenHash: key } });
      const { update, ...result } = advancePlayback(row, status, position);
      if (row && update) {
        const saved = await db.niceJobsIntroPlaybackSession.updateMany({ where: { id: row.id, lastHeartbeatAt: row.lastHeartbeatAt, status: row.status, completedAt: null }, data: update });
        if (!saved.count) return { complete: false };
      }
      return result;
    });
  }
  return { listForBoss, addLanguage, saveDraft, publish, unpublish, publicCatalog, publicFile, draftFile, startSession, playbackHeartbeat, hash };
}
export const niceJobsIntroMedia = createNiceJobsIntroMedia();
