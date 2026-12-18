import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrismaClient } from "@prisma/client";
import { niceJobsControlGroup, niceJobsControlGroups } from "@client/lib/nicejobs-control-navigation";
import { createTrainingSessions, trainingSessionInput, zonedInstant } from "@server/services/nicejobs/training-sessions";
import { UpcomingSessions } from "@server/views/app/nicejobs/level-live-sessions";

const { boundary, unlockedJob } = vi.hoisted(() => ({
  unlockedJob: vi.fn(),
  boundary: vi.fn(async () => ({
    company: { id: "company" }, product: { id: "product" }, personId: "person", userId: "user",
    ctx: {
      nodes: [{ type: "DIVISION", parentId: "company", id: "division" }],
      organizationIds: (key: string) => key === "nicejobs.onboarding.read" || key === "nicejobs.orientation.manage" ? ["division"] : [],
    },
  })),
}));
vi.mock("../services/nicejobs/applications", () => ({ applicationService: { internal: { unlockedJob } } }));
vi.mock("../services/nicejobs/employee", () => ({
  createEmployeeService: () => ({ internal: { boundary } }),
}));

const valid = {
  divisionId: "division", versionId: "version", jobKey: "JOB", title: "Orientation live session", startDate: "2026-12-10", startTime: "10:00",
  endDate: "2026-12-10", endTime: "11:00", timezone: "Asia/Kolkata",
};

describe("training session scheduling", () => {
  it.each([
    ["2026-12-18T19:30Z", "2026-12-18T20:00Z", /19 Dec 2026.*1:00\s*–\s*1:30\s*am IST/i],
    ["2026-12-19T18:00Z", "2026-12-19T19:00Z", /19 Dec 2026.*11:30\s*pm.*20 Dec 2026.*12:30\s*am IST/i],
  ] as const)("shows the participant the full IST range for a session starting at %s", (start, end, range) => {
    const html = renderToStaticMarkup(UpcomingSessions({ sessions: [{
      id: "session", title: "Practice", startsAt: new Date(start), endsAt: new Date(end), timezone: "UTC",
      division: { name: "Skool" }, version: { title: "Advisor", template: { code: "JOB" } },
      facilitator: null, description: null, location: null, joinUrl: null, capacity: null,
    }] }));
    expect(html).toContain("<strong>19</strong>");
    expect(html).toMatch(range);
  });

  it("stores a wall-clock time in the session timezone as a UTC instant", () => {
    expect(zonedInstant("2026-12-10", "10:00", "Asia/Kolkata").toISOString()).toBe("2026-12-10T04:30:00.000Z");
    expect(zonedInstant("2026-12-10", "10:00", "UTC").toISOString()).toBe("2026-12-10T10:00:00.000Z");
  });

  it("validates the safe authoring fields", () => {
    expect(trainingSessionInput.safeParse(valid).success).toBe(true);
    expect(trainingSessionInput.safeParse({ ...valid, jobKey: undefined }).success).toBe(false);
    expect(trainingSessionInput.safeParse({ ...valid, versionId: null }).success).toBe(false);
    expect(trainingSessionInput.safeParse({ ...valid, timezone: "Not/AZone" }).success).toBe(false);
    expect(trainingSessionInput.safeParse({ ...valid, joinUrl: "http://insecure.example" }).success).toBe(false);
    expect(trainingSessionInput.safeParse({ ...valid, capacity: 0 }).success).toBe(false);
  });

  it("limits sessions for a newly unlocked job to its own role, published version and divisions", async () => {
    const events = vi.fn().mockResolvedValue([]);
    const client = { $transaction: async (run: (db: unknown) => unknown) => run({
      niceJobsTrainingSession: { findMany: events },
    }) } as unknown as PrismaClient;
    const sessions = createTrainingSessions(client);
    const job = { key: "CAMPUS/mentor", versionId: "published" };
    unlockedJob.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "other", areas: [{divisionId:"other"}] })
      .mockResolvedValueOnce({ id: "published", areas: [{divisionId:"campus"}] });
    await sessions.upcoming("user", 6, job);
    await sessions.upcoming("user", 6, job);
    expect(events).not.toHaveBeenCalled();
    await sessions.upcoming("user", 6, job);
    expect(events.mock.calls[0][0].where).toEqual({ versionId: "published", jobKey: job.key, divisionId: { in: ["campus"] },
      status: "SCHEDULED", endsAt: { gte: expect.any(Date) } });
    const cursor = "ca830d34-869c-4047-9e46-0acbb0ba807a";
    unlockedJob.mockResolvedValueOnce({ id: "published", areas: [{ divisionId: "campus" }] });
    await sessions.upcoming("user", 7, job, cursor);
    expect(events.mock.calls[1][0]).toMatchObject({ cursor: { id: cursor }, skip: 1, take: 7,
      where: { versionId: "published", jobKey: job.key, divisionId: { in: ["campus"] } } });
  });

  it("creates a session for an authorized business area", async () => {
    const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "session", ...data }));
    const client = {
      $transaction: async (run: (db: unknown) => unknown) => run({
        niceJobsTrainingSession: { create }, niceJobsVersion: { findFirst: vi.fn().mockResolvedValue({ configuration: null, template: { code: "JOB" }, areas: [{ divisionId: "division" }] }) },
      }),
    } as unknown as PrismaClient;
    const service = createTrainingSessions(client, () => new Date("2026-12-09T00:00:00Z"));
    await expect(service.save("user", { ...valid, jobKey: "JOB/foreign" })).rejects.toThrow("cannot schedule training");
    expect(create).not.toHaveBeenCalled();
    await expect(service.save("user", valid))
      .resolves.toMatchObject({ id: "session" });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      versionId: "version", jobKey: "JOB", divisionId: "division", title: "Orientation live session", startsAt: new Date("2026-12-10T04:30:00.000Z"),
      endsAt: new Date("2026-12-10T05:30:00.000Z"), timezone: "Asia/Kolkata", authorId: "user",
    }) }));
    expect(boundary).toHaveBeenCalledWith(expect.anything(), "user");
  });

  it("rejects an area where the manager has no scheduling permission", async () => {
    boundary.mockResolvedValueOnce({
      company: { id: "company" }, product: { id: "product" }, personId: "person", userId: "user",
      ctx: { nodes: [{ type: "DIVISION", parentId: "company", id: "division" }], organizationIds: () => [] },
    } as never);
    const client = { $transaction: async (run: (db: unknown) => unknown) => run({}) } as unknown as PrismaClient;
    await expect(createTrainingSessions(client).save("user", valid)).rejects.toThrow("cannot schedule training");
  });
});

describe("training session navigation", () => {
  it("registers one Training workspace under Participants", () => {
    expect(niceJobsControlGroup("training-management")).toBe("participants");
    expect(niceJobsControlGroup("training-sessions")).toBeNull();
    expect(niceJobsControlGroup("training-content")).toBeNull();
    const participants = niceJobsControlGroups.find(group => group.key === "participants");
    expect(participants?.entries.map(entry => entry[0])).toEqual(["registration-review", "registered-participants", "participant-support-queue", "active-workforce", "monthly-activity-plans", "onboarding", "training-management", "my-reviews", "activation", "lead-pool", "pips"]);
  });
});
