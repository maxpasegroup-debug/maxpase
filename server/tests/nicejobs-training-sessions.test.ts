import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { niceJobsControlGroup, niceJobsControlGroups } from "@client/lib/nicejobs-control-navigation";
import { createTrainingSessions, trainingSessionInput, zonedInstant } from "@server/services/nicejobs/training-sessions";

const { boundary } = vi.hoisted(() => ({
  boundary: vi.fn(async () => ({
    company: { id: "company" }, product: { id: "product" }, personId: "person", userId: "user",
    ctx: {
      nodes: [{ type: "DIVISION", parentId: "company", id: "division" }],
      organizationIds: (key: string) => key === "nicejobs.onboarding.read" || key === "nicejobs.orientation.manage" ? ["division"] : [],
    },
  })),
}));
vi.mock("../services/nicejobs/employee", () => ({
  createEmployeeService: () => ({ internal: { boundary } }),
}));

const valid = {
  divisionId: "division", title: "Orientation live session", startDate: "2026-12-10", startTime: "10:00",
  endDate: "2026-12-10", endTime: "11:00", timezone: "Asia/Kolkata",
};

describe("training session scheduling", () => {
  it("stores a wall-clock time in the session timezone as a UTC instant", () => {
    expect(zonedInstant("2026-12-10", "10:00", "Asia/Kolkata").toISOString()).toBe("2026-12-10T04:30:00.000Z");
    expect(zonedInstant("2026-12-10", "10:00", "UTC").toISOString()).toBe("2026-12-10T10:00:00.000Z");
  });

  it("validates the safe authoring fields", () => {
    expect(trainingSessionInput.safeParse(valid).success).toBe(true);
    expect(trainingSessionInput.safeParse({ ...valid, timezone: "Not/AZone" }).success).toBe(false);
    expect(trainingSessionInput.safeParse({ ...valid, joinUrl: "http://insecure.example" }).success).toBe(false);
    expect(trainingSessionInput.safeParse({ ...valid, capacity: 0 }).success).toBe(false);
  });

  it("creates a session for an authorized business area", async () => {
    const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "session", ...data }));
    const client = {
      $transaction: async (run: (db: unknown) => unknown) => run({
        niceJobsTrainingSession: { create }, niceJobsVersion: { findFirst: vi.fn().mockResolvedValue({ id: "version" }) },
      }),
    } as unknown as PrismaClient;
    const service = createTrainingSessions(client, () => new Date("2026-12-09T00:00:00Z"));
    await expect(service.save("user", { ...valid, versionId: "11111111-1111-4111-8111-111111111111" }))
      .resolves.toMatchObject({ id: "session" });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      divisionId: "division", title: "Orientation live session", startsAt: new Date("2026-12-10T04:30:00.000Z"),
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
