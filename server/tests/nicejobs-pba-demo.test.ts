import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pbaApplicationInput, pbaDemoStore, pbaEntitlement } from "@server/services/demo/pba-admissions";
import { localPbaDemo, pbaDemoAdvisor } from "@server/services/demo/pba-template";

const applicant = { fullName: "Priya Demo", mobile: "9876543210", email: "", callTime: "Evening", consent: "yes", referral: pbaDemoAdvisor };
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("local PBA applications", () => {
  it("keeps the original advisor and contact details across manual and student retries", () => {
    const db = new DatabaseSync(":memory:");
    try {
      const store = pbaDemoStore(db);
      expect(store.apply(pbaApplicationInput.parse(applicant), {method: "admin", actor: "admin"})).toBe(true);
      expect(store.apply(pbaApplicationInput.parse({ ...applicant, fullName: "Changed", mobile: "+91 98765 43210", referral: null }))).toBe(false);
      const { rows } = store.list();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ fullName: "Priya Demo", enteredBy: "admin", referral: pbaDemoAdvisor, mobile: "+919876543210", callTime: "Evening", email: null });
      expect(pbaEntitlement(rows[0])).toBeNull();
      expect(db.prepare("SELECT consentAt FROM applications").get()?.consentAt).toBeTruthy();
    } finally { db.close(); }
  });

  it("credits shared links and manual entries to their advisor and keeps the original referral on a retry", () => {
    const db = new DatabaseSync(":memory:");
    try {
      const store = pbaDemoStore(db);
      const first = store.advisorCode("advisor-one");
      const second = store.advisorCode("advisor-two");
      expect(first).not.toBe(second);
      expect(store.advisorCode("advisor-one")).toBe(first);
      const student = pbaApplicationInput.parse({ ...applicant, referral: first });
      store.apply(student);
      const manual = pbaApplicationInput.parse({ ...applicant, mobile: "9876543211", referral: second });
      store.apply(manual, { method: "advisor", actor: "advisor-one" });
      expect(store.apply(manual, { method: "advisor", actor: "advisor-two" })).toBe(false);
      expect(store.list(undefined, first).rows).toMatchObject([
        { entryMethod: "advisor", enteredBy: "advisor-one", referral: first },
        { entryMethod: "student", enteredBy: null, referral: first }
      ]);
      expect(store.list(undefined, second).rows).toEqual([]);
      expect(() => store.apply({ ...student, referral: "DEMO-ADVISOR-00000000000000000000" })).toThrow("advisor code");
    } finally { db.close(); }
  });

  it("preserves student and admin entry methods when opening an older demo database", () => {
    const db = new DatabaseSync(":memory:");
    try {
      const current = pbaDemoStore(db);
      current.apply(pbaApplicationInput.parse(applicant));
      current.apply(pbaApplicationInput.parse({ ...applicant, mobile: "9876543211" }), { method: "admin", actor: "existing-admin" });
      db.exec("ALTER TABLE applications DROP COLUMN entryMethod");
      const reopened = pbaDemoStore(db);
      expect(reopened.list().rows).toMatchObject([
        { entryMethod: "admin", enteredBy: "existing-admin" },
        { entryMethod: "student", enteredBy: null }
      ]);
    } finally { db.close(); }
  });

  it("credits a verified referral once, uses the Indian calendar month and excludes full refunds", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T19:00:00Z"));
    const db = new DatabaseSync(":memory:");
    try {
      const store = pbaDemoStore(db);
      store.apply(pbaApplicationInput.parse(applicant));
      store.apply(pbaApplicationInput.parse({ ...applicant, mobile: "9876543211", referral: null }));
      const [direct, referred] = store.list().rows;
      expect(() => store.review(referred.id, "refund", "admin")).toThrow();
      store.review(referred.id, "verify", "admin", "enroll-1");
      expect(pbaEntitlement(store.list().rows[1])).toEqual({ rupees: 1000, due: "2027-02-10" });
      expect(() => store.review(direct.id, "verify", "admin", "ENROLL-1")).toThrow();
      store.review(direct.id, "verify", "admin", "enroll-2");
      expect(pbaEntitlement(store.list().rows[0])).toBeNull();
      store.review(referred.id, "refund", "admin");
      expect(pbaEntitlement(store.list().rows[1])).toBeNull();
      expect(() => store.review(referred.id, "verify", "admin", "ENROLL-1")).toThrow();
    } finally { db.close(); }
  });

  it("requires valid contact details and consent and accepts direct applications", () => {
    expect(pbaApplicationInput.safeParse({ ...applicant, referral: null }).success).toBe(true);
    for (const invalid of [{ consent: null }, { email: "invalid" }, { mobile: "123" }, { callTime: "other" }, { referral: "unknown" }, { fullName: " " }]) {
      expect(pbaApplicationInput.safeParse({ ...applicant, ...invalid }).success).toBe(false);
    }
    vi.stubEnv("NODE_ENV", "development");
    expect(localPbaDemo("localhost:3000")).toBe(true);
    expect(localPbaDemo("nicejobs.online")).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    expect(localPbaDemo("localhost:3000")).toBe(false);
  });
});
