import { createHash, randomUUID } from "node:crypto";
import { PrismaClient, type Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { AccessError } from "@server/services/authorization/engine";
import { operationalEvent } from "@server/services/domain/operational-events";
import { createEmployeeService } from "./employee";
import { r2ContentStorage, ContentStorageUnavailable } from "./r2-storage";
import { validateContentFile } from "./content-validation";
import { NiceJobsError } from "./input";
import { workspaceAssignments } from "./participant-lead-assignments";
import { workerKnowledgeWhere } from "./knowledge-access";
import { createOnboardingService } from "./onboarding";
import { linkedTrainingResource } from "./training-resource";

const uploadInput = z.object({ organizationId: z.string().min(1).max(120), postingRoleId: z.uuid().optional(), idempotencyKey: z.string().uuid(), filename: z.string().min(1).max(180), mime: z.string().max(100) }).strict();
const hash = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
export function createContentFiles(client: PrismaClient = prisma, storage = r2ContentStorage()) {
  const employee = createEmployeeService(client).internal;
  async function authority(db: Prisma.TransactionClient, userId: string, organizationId: string, manage = true) {
    const b = await employee.boundary(db, userId);
    if (organizationId !== b.company.id && !b.ctx.nodes.some(node => node.id === organizationId && node.parentId === b.company.id && node.status === "ACTIVE")) throw new AccessError("Content scope unavailable");
    await b.ctx.requireAccess("nicejobs.knowledge.read", { organizationId });
    if (manage) await b.ctx.requireAccess("nicejobs.knowledge.manage", { organizationId });
    return b;
  }
  async function authorizeIn(db: Prisma.TransactionClient, userId: string, organizationId: string, id: string, mediaType?: string, attach = true) {
    z.string().uuid().parse(id);
    const b = await authority(db, userId, organizationId, attach);
    const file = await db.niceJobsContentFile.findFirst({ where: { id, companyId: b.company.id, organizationId, postingRoleId: null } });
    if (!file || mediaType && mediaType !== "CUSTOMER_MATERIAL" && file.mediaType !== mediaType) throw new AccessError("Uploaded file must belong to this scope and match the resource type");
    await storage.verify(file);
    return file;
  }
  async function uploadAuthority(db: Prisma.TransactionClient, userId: string, organizationId: string, postingRoleId?: string) {
    if (!postingRoleId) return authority(db, userId, organizationId);
    const b = await employee.boundary(db, userId);
    if (!b.ctx.nodes.some(node => node.id === organizationId && node.parentId === b.company.id && node.type === "DIVISION" && node.status === "ACTIVE"))
      throw new AccessError("Job business area unavailable");
    if (!(await b.ctx.decide("nicejobs.job.edit", { organizationId })).allowed)
      await b.ctx.requireAccess("nicejobs.job.create", { organizationId });
    return b;
  }
  async function upload(userId: string, raw: unknown, bytes: Uint8Array) {
    const c = uploadInput.parse(raw);
    await client.$transaction(db => uploadAuthority(db, userId, c.organizationId, c.postingRoleId));
    const validated = await validateContentFile(c.filename, c.mime, bytes), digest = hash(bytes);
    const fingerprint = hash(JSON.stringify({ ...validated, organizationId: c.organizationId, postingRoleId: c.postingRoleId, digest }));
    const findPrior = () => client.niceJobsContentFile.findUnique({ where: { uploaderUserId_idempotencyKey: { uploaderUserId: userId, idempotencyKey: c.idempotencyKey } } });
    async function reuse(file: NonNullable<Awaited<ReturnType<typeof findPrior>>>) {
      if (file.fingerprint !== fingerprint) throw new NiceJobsError("Upload retry does not match the original file");
      await storage.verify(file);
      return file;
    }
    const prior = await findPrior();
    if (prior) return reuse(prior);
    const id = randomUUID();
    await storage.write(id, bytes);
    try {
      const file = await client.$transaction(async db => {
        const b = await uploadAuthority(db, userId, c.organizationId, c.postingRoleId);
        await db.$queryRaw`SELECT id FROM "Organization" WHERE id = ${b.company.id} FOR UPDATE`;
        const existing = await db.niceJobsContentFile.findUnique({ where: { uploaderUserId_idempotencyKey: { uploaderUserId: userId, idempotencyKey: c.idempotencyKey } } });
        if (existing) return existing;
        const totals = await db.niceJobsContentFile.aggregate({ where: { companyId: b.company.id }, _sum: { bytes: true }, _count: true });
        if ((totals._sum.bytes ?? 0) + bytes.byteLength > 10 * 1024 ** 3 || totals._count >= 10000) throw new NiceJobsError("Content storage quota reached; contact the administrator");
        const file = await db.niceJobsContentFile.create({ data: { id, companyId: b.company.id, organizationId: c.organizationId, postingRoleId: c.postingRoleId, uploaderUserId: userId, idempotencyKey: c.idempotencyKey, fingerprint, digest, ...validated } });
        await operationalEvent(db, { actorUserId: userId, actorPersonId: b.personId, organizationId: c.organizationId, action: "nicejobs.content.uploaded", entityType: "NiceJobsContentFile", entityId: id, result: "SUCCESS", metadata: { bytes: file.bytes, mime: file.mime, digest } });
        return file;
      }, { timeout: 20000 });
      if (file.id !== id) {
        if (file.fingerprint !== fingerprint) throw new NiceJobsError("Upload retry does not match the original file");
        await storage.rollback(id);
        return reuse(file);
      }
      return file;
    } catch (error) {
      const committed = await client.niceJobsContentFile.findUnique({ where: { id } });
      if (!committed) await storage.rollback(id);
      throw error;
    }
  }
  async function readData(file: { id: string; bytes: number; digest: string }) {
    const bytes = await storage.read(file.id);
    if (bytes.length !== file.bytes || hash(bytes) !== file.digest) throw new ContentStorageUnavailable("Stored file integrity check failed");
    return bytes;
  }
  async function authorizeDownload(userId: string, versionId: string, management = false, applicationReference?: string) {
    const file = await client.$transaction(async db => {
      const b = await employee.boundary(db, userId);
      const version = await db.niceJobsKnowledgeVersion.findFirst({ where: { id: versionId, content: { companyId: b.company.id, kind: "RESOURCE" } }, include: { content: true } });
      if (!version?.privateReference) throw new AccessError("File unavailable");
      if (applicationReference) {
        if (management) throw new AccessError("Invalid training access mode");
        z.string().uuid().parse(applicationReference);
        const training = createOnboardingService(client).internal, ctx = await training.boundary(db,userId,true), enrollment = await training.load(db,ctx,applicationReference,true);
        await training.requireReadableResource(db,enrollment,versionId);
        await linkedTrainingResource(db,enrollment,versionId);
      } else if (management) await authority(db, userId, version.organizationId, false);
      else {
        const authorized = await workspaceAssignments(db,employee,b);
        if (!authorized.length || !await db.niceJobsKnowledgeVersion.findFirst({where:{id:versionId,OR:authorized.map(a => workerKnowledgeWhere(b.ctx,a,b.company.id,"RESOURCE",new Date()))},select:{id:true}})) throw new AccessError("File unavailable");
      }
      const file = await db.niceJobsContentFile.findFirst({ where: { id: version.privateReference, companyId: b.company.id, organizationId: version.organizationId } });
      if (!file) throw new AccessError("File unavailable");
      await operationalEvent(db, { actorUserId: userId, actorPersonId: b.personId, organizationId: version.organizationId, action: "nicejobs.content.accessed", entityType: "NiceJobsKnowledgeVersion", entityId: version.id, result: "SUCCESS", metadata: { fileId: file.id, version: version.number, management } });
      return file;
    }, { timeout: 20000 });
    return file;
  }
  async function download(userId: string, versionId: string, management = false, applicationReference?: string) {
    const file = await authorizeDownload(userId, versionId, management, applicationReference);
    return { file, bytes: await readData(file) };
  }
  async function publicIntroVideo() {
    const company = await client.organization.findUnique({ where: { slug: "aira-skill-city" }, select: { id: true } });
    const career = await client.organization.findUnique({ where: { slug: "aira-career-hub" }, select: { id: true, parentId: true } });
    if (!company || career?.parentId !== company.id) return null;
    const introduction = await client.niceJobsPortalIntroduction.findUnique({ where: { companyId_languageCode: { companyId: company.id, languageCode: "en" } } });
    if (!introduction?.publishedAt || introduction.publishedMediaType !== "VIDEO" || !introduction.publishedMediaFileId || (introduction.publishedDurationSeconds ?? 0) < 3) return null;
    const file = await client.niceJobsContentFile.findFirst({ where: { id: introduction.publishedMediaFileId, companyId: company.id, organizationId: career.id, mediaType: "VIDEO" } });
    if (!file) return null;
    const bytes = await readData(file);
    return { file, bytes };
  }
  async function readStoredFile(id: string) {
    const file = await client.niceJobsContentFile.findUnique({ where: { id } });
    if (!file) throw new AccessError("Content unavailable");
    return { file, bytes: await readData(file) };
  }
  return { upload, authorizeIn, authorizeDownload, download, publicIntroVideo, readStoredFile, storage, async preflight(userId: string, organizationId: string, postingRoleId?: string) { return client.$transaction(db => uploadAuthority(db, userId, organizationId, postingRoleId)); }, async authorize(userId: string, organizationId: string, id: string) { const file = await client.$transaction(db => authorizeIn(db, userId, organizationId, id)); return { privateHandle: file.id, mimeType: file.mime, filename: file.filename, mediaType: file.mediaType }; } };
}
export const contentFiles = createContentFiles();
