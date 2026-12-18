import { expect, it, vi } from "vitest";
import { createContext, requests } from "@server/http/context";
import { applicationAction } from "@server/controllers/forms/application";
import { advisorLessonForm } from "@server/controllers/forms/advisor-training";
import { saveParticipantAccount } from "@server/controllers/forms/participant-account";
import { levelLeadForm } from "@server/controllers/forms/level-leads";
import { levelLeads } from "@server/services/nicejobs/level-leads";
import { participantAccount } from "@server/services/nicejobs/participant-account";

import { applicationService } from "@server/services/nicejobs/applications";
import { recruitmentService } from "@server/services/nicejobs/recruitment";
import { preOfferService } from "@server/services/nicejobs/pre-offer";
import { leadService } from "@server/services/nicejobs/leads";
import { trackerParticipants } from "@server/services/nicejobs/tracker-participants";

vi.mock("@server/services/portals/request", () => ({ requestPortal: async () => ({ site: { id: "jobs" }, paths: { gateway: "/gateway" } }) }));
const workspace = vi.hoisted(() => vi.fn(async () => "participant"));
vi.mock("@server/services/portals/session", () => ({
  getWorkspacePortalSession: async () => ({ userId: "participant" }), requestJobsWorkspace: workspace,
}));
vi.mock("@server/services/portals/policy", () => ({ requirePortalAccess: vi.fn() }));
vi.mock("@server/services/security/rate-limit", async original => ({
  ...await original<typeof import("@server/services/security/rate-limit")>(), consumeSecurityBudget: vi.fn(),
}));

const hiringActions = [
  vi.spyOn(applicationService, "create"), vi.spyOn(applicationService, "mutate"),
  vi.spyOn(recruitmentService, "mutate"), vi.spyOn(recruitmentService, "setAutoJoin"),
  vi.spyOn(preOfferService, "mutate"),
];
for (const action of hiringActions) action.mockRejectedValue(new Error("Unexpected hiring action"));
const lead = vi.spyOn(leadService, "mutate").mockResolvedValue({ id: "lead-1" });

it("keeps a submitted admission visible after leaving the follow-up filter", async () => {
  const request = vi.spyOn(levelLeads, "requestAdmission").mockResolvedValueOnce(undefined);
  const form = new FormData();
  form.set("operation", "requestAdmission");
  form.set("jobKey", "JOB-001/advisor");
  form.set("id", "280fc08f-acf2-4cc5-a999-80d430ac9de5");
  form.set("revision", "1");
  const result = requests.run(createContext(new Headers()), () => levelLeadForm(form));
  await expect(result).rejects.toMatchObject({ status: 303,
    location: "/gateway?view=level-details&job=JOB-001%2Fadvisor&tool=level-leads&filter=pending&leadId=280fc08f-acf2-4cc5-a999-80d430ac9de5" });
  expect(request).toHaveBeenCalledOnce();
  request.mockRestore();
});

it.each(["resolve", "reassign", "escalate", "route", "request", "profile", "language"])(
  "restricts the %s account command to the correct workspace", async type => {
    const save = vi.spyOn(participantAccount, "save").mockResolvedValue(undefined);
    const form = new FormData();
    form.set("realm", "jobs");
    form.set("type", type);
    const staff = ["resolve", "reassign", "escalate", "route"].includes(type);
    workspace.mockResolvedValueOnce(staff ? "participant" : "admin");
    await expect(saveParticipantAccount(form)).resolves.toHaveProperty("error");
    expect(save).not.toHaveBeenCalled();
    workspace.mockResolvedValueOnce(staff ? "admin" : "participant");
    await expect(saveParticipantAccount(form)).resolves.toHaveProperty("message");
    expect(save).toHaveBeenCalledOnce();
    save.mockRestore();
  }
);

function submit(operation: string) {
  const form = new FormData();
  form.set("realm", "jobs");
  form.set("operation", operation);
  form.set("command", JSON.stringify({ operation: operation === "LEAD" ? "CREATE" : "ACCEPT_OFFER" }));
  form.set("agreeJoiningTerms", "accepted");
  return requests.run(createContext(new Headers()), () => applicationAction({}, form));
}

it.each(["CREATE", "SUBMIT", "PRE_OFFER", "APPLICANT_SIA", "RECRUITMENT", "ACCEPT_OFFER", "ENABLE_AUTO_JOIN", "DISABLE_AUTO_JOIN"])(
  "prevents an old participant form from performing %s", async operation => {
    await expect(submit(operation)).resolves.toEqual({ error: "Open Your Levels to continue with your job." });
    for (const mutation of hiringActions)
      expect(mutation).not.toHaveBeenCalled();
  }
);

it("keeps lead recording available through the shared form handler", async () => {
  await expect(submit("LEAD")).resolves.toEqual({ success: "Saved", reference: "lead-1" });
  expect(lead).toHaveBeenCalledWith("participant", { operation: "CREATE" });
});

it.each(["publish", "review", "organize", "updateContent"])(
  "rejects a stale admin %s form without a particular job", async operation => {
    for (const key of [null, "", "general"]) {
      const form = new FormData();
      form.set("operation", operation);
      if (key !== null) form.set("jobKey", key);
      workspace.mockResolvedValueOnce("admin");
      await expect(advisorLessonForm(form)).resolves.toEqual({ error: "Open a job in Job postings to manage its lessons and practice reviews." });
    }
  },
);

it.each(["TRACKER_PARTICIPANT", "CONFIRM_TRACKER_ADMISSION"])(
  "blocks %s from the retired programme-wide admin form", async operation => {
    const save = vi.spyOn(trackerParticipants, "save").mockResolvedValue("record");
    const confirm = vi.spyOn(trackerParticipants, "confirm").mockResolvedValue("record");
    workspace.mockResolvedValueOnce("admin");
    await expect(submit(operation)).resolves.toEqual({ error: "Open the job in Job postings and select Admission verification." });
    expect(save).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    save.mockRestore();
    confirm.mockRestore();
  },
);

it.each(["CREATE", "SUBMIT", "RECRUITMENT", "PRE_OFFER", "ISSUE_OFFER", "ANSWER_APPEAL"])(
  "prevents a stale admin form from performing %s", async operation => {
    workspace.mockResolvedValueOnce("admin");
    await expect(submit(operation)).resolves.toEqual({ error: "Manage job levels in Job postings." });
    for (const action of hiringActions) expect(action).not.toHaveBeenCalled();
  },
);
