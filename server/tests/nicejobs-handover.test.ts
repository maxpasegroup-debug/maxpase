import { describe, expect, it, vi } from "vitest";
import { firstCycleDraft } from "@server/services/nicejobs/first-cycle";
import { curriculumIssues, curriculumSchedule, emptyCurriculum } from "@server/services/nicejobs/curriculum";
import { sendOfferEmail } from "@server/services/nicejobs/offer-email";
import { chooseMentorAction, type MentorAction } from "@server/services/nicejobs/daily-mentor";
import { initialOpportunities } from "@server/services/nicejobs/initial-opportunities";
import { participantLabels, participantLanguage, participantPlanCopy } from "@client/lib/participant-language";

describe("launch journey", () => {
  it("offers only the two launch drafts and requires review of every day", () => {
    expect(initialOpportunities("company", "AIRA").map(r => r.code)).toEqual(["JOB-001", "JOB-DCM"]);
    for (const role of ["JOB-001", "JOB-DCM"] as const) {
      const plan = firstCycleDraft(role);
      plan.curriculum = { dayMode: "CALENDAR", timezone: "Asia/Kolkata", workingWeekdays: [], pauseRule: "HUMAN_REVIEW_FIXED_CALENDAR", rescheduleRule: "HUMAN_REVIEW_EXTENSION" };
      expect(curriculumIssues(plan)).toEqual([]);
      expect(plan.assessment?.kind).toBe("HUMAN");
      expect(plan.stages[2].activities[9].reviewRequired).toBe(true);
      expect(curriculumSchedule(plan, new Date("2026-03-01T00:00:00Z")).at(-1)?.date).toBe("2026-03-30");
      expect(curriculumSchedule({ ...emptyCurriculum(), curriculum: plan.curriculum }, new Date())).toHaveLength(100);
    }
  });
  it("uses complete navigation and guidance labels for every introduction language", () => {
    expect(participantLanguage("toString")).toBe("en");
    for (const locale of ["en", "hi", "kn", "ml", "ta"]) {
      const words = { ...participantLabels(locale), ...participantPlanCopy(locale) };
      expect(Object.values(words).every(value => typeof value === "string" && value.length > 0)).toBe(true);
    }
  });
  it("ranks eligible work by the personal goal and ignores invented model actions", async () => {
    const choices: MentorAction[] = [{ action: "task", view: "my-work", detail: "Follow up on calls" }, { action: "task", view: "my-work", detail: "Practise counselling" }];
    const profile = { vision: { outcome: "Improve counselling", reason: "", nextStep: "Rehearse counselling", dailyMinutes: 20 }, target: 5000 };
    const answer = (content: string) => vi.fn(async () => Response.json({ message: { content } }));
    expect((await chooseMentorAction(choices, profile, 2, "", answer(""))).action).toBe(choices[1]);
    expect((await chooseMentorAction(choices, profile, 2, "fixture", answer('{"index":7}'))).action).toBe(choices[1]);
    expect((await chooseMentorAction(choices, profile, 2, "fixture", answer('{"index":1}'))).action).toBe(choices[0]);
  });
  it("emails the issued document with a stable provider key", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: "receipt" }));
    const env = { ...process.env, NICEJOBS_AUTH_FROM: "sender@example.invalid", RESEND_API_KEY: "fixture", APP_ORIGIN: "https://nicejobs-production.up.railway.app" };
    await expect(sendOfferEmail({ reference: "version-id", recipient: "verified@example.invalid", html: "<p>Approved terms</p>" }, env, transport)).resolves.toBe("receipt");
    const request = transport.mock.calls[0][1]!;
    expect(request.headers).toMatchObject({ "Idempotency-Key": "nicejobs-offer/version-id" });
    const message = JSON.parse(String(request.body));
    expect(message.to).toEqual(["verified@example.invalid"]);
    expect(message.text).toContain("https://nicejobs.online/login");
    expect(Buffer.from(message.attachments[0].content, "base64").toString()).toBe("<p>Approved terms</p>");
  });
});
