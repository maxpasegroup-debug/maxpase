import { unlockedDemoJobs } from "@demo/engine";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { z } from "zod";
import { plainText } from "../security/plain-text";
import { demoServerDirectory, readDemoSession } from "./storage";
import { allowDemo, demoCookie, validDemoId } from "./access";
import { demoWorkspaceLabel } from "./workspace-label";
import { cookies } from "@server/http/context";
import { employeeService } from "../nicejobs/employee";
import { workspaceAssignments } from "../nicejobs/participant-lead-assignments";
import { prisma } from "@server/models/db";
import { readTransaction } from "@server/models/read-transaction";
import { callTimes, localPbaDemo, pbaDemoAdvisor, pbaDemoIncentive, pbaReceiptCookie, type PbaEntryMethod } from "./pba-template";
import { siteById } from "../portals/sites";
import { getAuthorizedPortalSession } from "../portals/session";

export async function pbaDemoAdmin() {
  const identity = await getAuthorizedPortalSession(siteById("jobs")!, false, "admin");
  if (!identity?.access.directorAppointment) return null;
  const { ctx, divisionId } = identity.access;
  const permission = await ctx.decide("nicejobs.finance.reconcile", { organizationId: divisionId });
  return permission.allowed ? identity.session.userId : null;
}

export async function pbaReceiptName(nonce: unknown, actor?: string): Promise<string | undefined> {
  if (typeof nonce !== "string") return;
  const value = (await cookies()).get(pbaReceiptCookie)?.value;
  if (!value) return;
  try {
    const receipt = JSON.parse(value);
    if (receipt?.receipt === nonce && receipt.actor === actor && typeof receipt.firstName === "string") return receipt.firstName.slice(0, 120);
  } catch { /* Expired or invalid receipts leave the form open for a new entry. */ }
}

export async function pbaAdvisorActor(host: string | null) {
  if (!localPbaDemo(host)) return null;
  if (allowDemo(host)) {
    const id = (await cookies()).get(demoCookie)?.value;
    if (validDemoId(id)) {
      const demo = readDemoSession(id);
      if (demo) return unlockedDemoJobs(demo.state).some(job => job.id === "aira")
        ? "demo:" + demoWorkspaceLabel(id) : null;
    }
  }
  const identity = await getAuthorizedPortalSession(siteById("jobs")!);
  if (!identity) return null;
  const { userId } = identity.session;
  const employee = employeeService.internal;
  return readTransaction(prisma, async db => {
    const boundary = await employee.boundary(db, userId);
    const assignments = await workspaceAssignments(db, employee, boundary);
    return assignments.some(a => a.version.template.code === "JOB-001") ? userId : null;
  });
}

export const pbaApplicationInput = z.object({
  fullName: plainText(120, 1),
  mobile: z.string().trim().max(30).transform((value, ctx) => {
    const phone = parsePhoneNumberFromString(value, { defaultCountry: "IN", extract: false });
    if (phone?.isValid()) return phone.number;
    ctx.addIssue({ code: "custom", message: "Enter a valid mobile number, including the country code for numbers outside India." });
    return z.NEVER;
  }),
  email: z.union([z.literal(""), z.email().max(254)]),
  callTime: z.enum(callTimes),
  consent: z.literal("yes"),
  referral: z.union([z.literal(pbaDemoAdvisor), z.string().regex(/^DEMO-ADVISOR-[A-F0-9]{20}$/)]).nullable()
});

type Review = "verify" | "refund";
type Application = {
  id: number; fullName: string; mobile: string; email: string | null; callTime: string;
  referral: string | null; verifiedAt: string | null; refundedAt: string | null; enrollment: string | null;
  enteredBy: string | null; entryMethod: PbaEntryMethod;
};
export class PbaReviewError extends Error {}

export function pbaEntitlement(row: Pick<Application, "referral" | "verifiedAt" | "refundedAt">) {
  if (!row.referral || !row.verifiedAt || row.refundedAt) return null;
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Kolkata", year: "numeric", month: "numeric" })
    .formatToParts(new Date(row.verifiedAt));
  const year = Number(parts.find(p => p.type === "year")!.value);
  const month = Number(parts.find(p => p.type === "month")!.value);
  return { rupees: pbaDemoIncentive, due: new Date(Date.UTC(year, month, 10)).toISOString().slice(0, 10) };
}

export function pbaDemoStore(db: DatabaseSync) {
  db.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS advisors (actor TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY, fullName TEXT NOT NULL, mobile TEXT NOT NULL UNIQUE,
      email TEXT, callTime TEXT NOT NULL, consentAt TEXT NOT NULL, referral TEXT, enteredBy TEXT,
      entryMethod TEXT NOT NULL DEFAULT 'student',
      enrollment TEXT UNIQUE, verifiedAt TEXT, verifiedBy TEXT, refundedAt TEXT, refundedBy TEXT
    )`);
  const hasEntryMethod = db.prepare("SELECT 1 FROM pragma_table_info('applications') WHERE name = 'entryMethod'");
  if (!hasEntryMethod.get()) {
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!hasEntryMethod.get()) {
        db.exec(`ALTER TABLE applications ADD COLUMN entryMethod TEXT NOT NULL DEFAULT 'student';
          UPDATE applications SET entryMethod = 'admin' WHERE enteredBy IS NOT NULL`);
      }
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  }
  function advisorCode(actor: string) {
    const find = db.prepare("SELECT code FROM advisors WHERE actor = ?");
    const existing = find.get(actor);
    if (existing) return String(existing.code);
    db.prepare("INSERT INTO advisors (actor, code) VALUES (?, 'DEMO-ADVISOR-' || hex(randomblob(10))) ON CONFLICT(actor) DO NOTHING").run(actor);
    return String(find.get(actor)!.code);
  }
  function knownReferral(code: string) {
    return code === pbaDemoAdvisor || Boolean(db.prepare("SELECT 1 FROM advisors WHERE code = ?").get(code));
  }
  return {
    advisorCode, knownReferral,
    apply(data: z.output<typeof pbaApplicationInput>, entry?: { method: "advisor" | "admin"; actor: string }) {
      const referral = entry?.method === "advisor" ? advisorCode(entry.actor) : data.referral;
      if (referral && !knownReferral(referral)) throw new PbaReviewError("Check the demo advisor code.");
      const result = db.prepare(`INSERT INTO applications (fullName, mobile, email, callTime, consentAt, referral, enteredBy, entryMethod)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(mobile) DO NOTHING`)
        .run(data.fullName, data.mobile, data.email || null, data.callTime, new Date().toISOString(), referral, entry?.actor ?? null, entry?.method ?? "student");
      return Boolean(result.changes);
    },
    list(before?: number, referral?: string) {
      const records = db.prepare(`SELECT id, fullName, mobile, email, callTime, referral, enteredBy, entryMethod, verifiedAt, refundedAt, enrollment
        FROM applications WHERE id < ? ${referral ? "AND referral = ?" : ""} ORDER BY id DESC LIMIT 21`)
        .all(before ?? Number.MAX_SAFE_INTEGER, ...(referral ? [referral] : [])) as Application[];
      return { rows: records.slice(0, 20), next: records.length > 20 ? records[19].id : null };
    },
    review(id: number, action: Review, actor: string, enrollment?: string) {
      const now = new Date().toISOString();
      if (action === "verify") {
        const reference = enrollment?.trim().toUpperCase();
        if (!reference || reference.length > 120) throw new PbaReviewError("Enter the enrollment reference you verified.");
        const changed = db.prepare(`UPDATE applications SET enrollment = ?, verifiedAt = ?, verifiedBy = ?
          WHERE id = ? AND verifiedAt IS NULL AND NOT EXISTS (SELECT 1 FROM applications WHERE enrollment = ?)`)
          .run(reference, now, actor, id, reference);
        if (!changed.changes) throw new PbaReviewError("This enrollment was already reviewed or its reference was already used.");
      } else {
        const changed = db.prepare(`UPDATE applications SET refundedAt = ?, refundedBy = ?
          WHERE id = ? AND verifiedAt IS NOT NULL AND refundedAt IS NULL`).run(now, actor, id);
        if (!changed.changes) throw new PbaReviewError("Only a verified enrollment can be marked fully refunded.");
      }
    }
  };
}

export function withPbaDemo<T>(host: string | null, run: (store: ReturnType<typeof pbaDemoStore>) => T) {
  if (!localPbaDemo(host)) throw new Error("The local PBA demo is unavailable.");
  const dir = join(demoServerDirectory(), ".local", "nicejobs-demo");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dir, "pba-applications.db"));
  try { return run(pbaDemoStore(db)); } finally { db.close(); }
}
