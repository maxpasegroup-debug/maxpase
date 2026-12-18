import { expect, it } from "vitest";
import { milestoneProgress } from "@server/services/nicejobs/level-admissions";
import { jobNoticeHref } from "@server/services/nicejobs/participant-notifications";
import { leadFilter } from "@server/services/nicejobs/level-leads";
import { dayMs } from "@server/services/nicejobs/lesson-progress";

it("uses the full bonus window and counts verified submissions before its end", () => {
  const start = new Date("2026-10-01T12:00Z");
  const end = new Date(+start + 30 * dayMs);
  const rule = { days: 30, admissions: 2, createdAt: new Date(+start - 1) };
  expect(milestoneProgress(rule, start, [start, new Date(+end - 1), end], new Date(+end + dayMs)))
    .toEqual({ start, end, count: 2, eligible: true, expired: true });
  expect(milestoneProgress({ ...rule, createdAt: start }, new Date(+start - dayMs), [new Date(+start - 1)], start))
    .toMatchObject({ start, end, count: 0, eligible: false, expired: false });
});

it("keeps notification destinations under the correct job level", () => {
  expect(jobNoticeHref("job-update:JOB-001/advisor:review:id")).toBe("?view=level-details&job=JOB-001%2Fadvisor&tool=lessons");
  expect(jobNoticeHref("job-update:JOB-001/advisor:followup:id:today")).toBe("?view=level-details&job=JOB-001%2Fadvisor&tool=level-leads&filter=follow-up");
  expect(jobNoticeHref("job-update:JOB-001/advisor:unlock:1")).toBe("?view=level-details&job=JOB-001%2Fadvisor");
  expect(jobNoticeHref("job-update:JOB-001:external:url")).toBeUndefined();
  const id = "280fc08f-acf2-4cc5-a999-80d430ac9de5";
  const lesson = "?view=level-details&job=JOB-001&tool=lessons&lesson=" + id + "#lesson-" + id;
  expect(jobNoticeHref("job-update:JOB-001:review:response", id)).toBe(lesson);
  expect(jobNoticeHref("job-update:JOB-001:lesson:" + id + ":timestamp")).toBe(lesson);
  expect(jobNoticeHref("job-update:JOB-001:followup:" + id + ":today")).toBe("?view=level-details&job=JOB-001&tool=level-leads&leadId=" + id);
});

it("filters only verified leads into Admissions, keeping follow-ups separate", () => {
  expect(leadFilter("admissions")).toEqual({ admissionStatus: "VERIFIED" });
  expect(leadFilter("pending")).toEqual({ admissionStatus: "REQUESTED" });
  expect(leadFilter("corrections")).toEqual({ admissionStatus: "RETURNED" });
  const today = new Date("2026-12-18");
  expect(leadFilter("due", today)).toEqual({ ...leadFilter("follow-up"), followUp: { lte: today } });
  expect(leadFilter("follow-up")).toMatchObject({ followUp: { not: null }, stage: { not: "Closed" }, admissionStatus: { in: ["NONE","RETURNED"] } });
  expect(leadFilter("unknown")).toEqual({});
});
