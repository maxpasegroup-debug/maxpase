import { DatabaseSync } from "node:sqlite";
import { afterEach, expect, it, vi } from "vitest";
import * as admissions from "@server/services/demo/pba-admissions";
import * as csrf from "@server/services/security/csrf";
import { submitPbaDemo } from "@server/view-actions/pba-demo";

const workspace = vi.hoisted(() => ({ current: "participant" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-nicejobs-workspace": workspace.current, host: "localhost:3000", origin: "http://localhost:3000" }),
  cookies: async () => ({ get: () => undefined, set: vi.fn() })
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
afterEach(() => { workspace.current = "participant"; vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it("requires the existing admin for manual intake and records the original referral and entry method", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const db = new DatabaseSync(":memory:");
  try {
    const store = admissions.pbaDemoStore(db);
    const save = vi.spyOn(admissions, "withPbaDemo").mockImplementation((_host, run) => run(store));
    const auth = vi.spyOn(admissions, "pbaDemoAdmin").mockResolvedValue(null);
    const token = vi.spyOn(csrf, "validCsrf").mockReturnValue(true);
    const form = new FormData();
    for (const [key, value] of Object.entries({ fullName: "Priya Example", mobile: "9876543210",
      email: "", callTime: "Morning", consent: "yes", advisorCode: "demo-advisor-001" })) form.set(key, value);
    expect(await submitPbaDemo(null, "admin", {}, form)).toHaveProperty("error");
    expect(save).not.toHaveBeenCalled();
    auth.mockResolvedValue("existing-admin");
    expect(await submitPbaDemo(null, "admin", {}, form)).toHaveProperty("error");
    expect(auth).not.toHaveBeenCalled();
    workspace.current = "admin";
    token.mockReturnValueOnce(false);
    expect(await submitPbaDemo(null, "admin", {}, form)).toHaveProperty("error");
    expect(save).not.toHaveBeenCalled();
    await expect(submitPbaDemo(null, "admin", {}, form)).rejects.toMatchObject({ digest: expect.stringContaining("/sites/jobs/admin?view=admissions&pbaEntry=manual") });
    expect(await submitPbaDemo(null, "admin", {}, form)).toHaveProperty("error");
    expect(store.list().rows).toMatchObject([{ enteredBy: "existing-admin", referral: "DEMO-ADVISOR-001" }]);
  } finally { db.close(); }
});

it("rechecks advisor access at submission and ignores any advisor code supplied by the browser", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const db = new DatabaseSync(":memory:");
  try {
    const store = admissions.pbaDemoStore(db);
    const save = vi.spyOn(admissions, "withPbaDemo").mockImplementation((_host, run) => run(store));
    const advisor = vi.spyOn(admissions, "pbaAdvisorActor").mockResolvedValue(null);
    vi.spyOn(csrf, "validCsrf").mockReturnValue(true);
    const form = new FormData();
    for (const [key, value] of Object.entries({ fullName: "Alex Demo", mobile: "9876543210",
      callTime: "Morning", consent: "yes", advisorCode: "DEMO-ADVISOR-001" })) form.set(key, value);
    expect(await submitPbaDemo(null, "advisor", {}, form)).toHaveProperty("error");
    expect(save).not.toHaveBeenCalled();
    advisor.mockResolvedValue("advisor-one");
    await expect(submitPbaDemo("DEMO-ADVISOR-001", "advisor", {}, form)).rejects.toMatchObject({ digest: expect.stringContaining("?view=admission-tracker&pbaEntry=manual") });
    expect(store.list().rows).toMatchObject([{ entryMethod: "advisor", enteredBy: "advisor-one", referral: store.advisorCode("advisor-one"), verifiedAt: null }]);
  } finally { db.close(); }
});
