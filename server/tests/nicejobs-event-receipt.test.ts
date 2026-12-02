import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@server/controllers/http/api/nicejobs/events/connectionId";
import { niceJobsSourceService } from "@server/services/nicejobs/source-events";
import { AccessError } from "@server/services/authorization/engine";
import { consumeSecurityBudget, RateLimitError } from "@server/services/security/rate-limit";
import { z } from "zod";

vi.mock("@server/services/nicejobs/source-events", () => ({ niceJobsSourceService: { ingest: vi.fn() } }));
vi.mock("@server/services/security/rate-limit", async importOriginal => ({
  ...await importOriginal<typeof import("@server/services/security/rate-limit")>(),
  consumeSecurityBudget: vi.fn()
}));

function receive(body = "{}") {
  const request = new Request("http://localhost/events/partner", {
    method: "POST", headers: { "Content-Type": "application/json" }, body
  });
  return POST(request, { params: Promise.resolve({ connectionId: "partner" }) });
}

beforeEach(() => vi.resetAllMocks());

it("acknowledges persistence and reports infrastructure failures as retryable", async () => {
  vi.mocked(consumeSecurityBudget).mockRejectedValueOnce(new Error("database unavailable"));
  expect((await receive()).status).toBe(503);
  expect(niceJobsSourceService.ingest).not.toHaveBeenCalled();
  vi.mocked(niceJobsSourceService.ingest).mockRejectedValueOnce(new Error("transaction timed out"));
  expect((await receive()).status).toBe(503);
  expect((await receive()).status).toBe(202);
});

it("preserves client errors and rate limiting", async () => {
  vi.mocked(consumeSecurityBudget).mockRejectedValueOnce(new RateLimitError());
  expect((await receive()).status).toBe(429);
  expect((await receive("a".repeat(16385))).status).toBe(400);
  expect(niceJobsSourceService.ingest).not.toHaveBeenCalled();
  for (const error of [new AccessError("Invalid event"), new SyntaxError(), z.string().safeParse(null).error]) {
    vi.mocked(niceJobsSourceService.ingest).mockRejectedValueOnce(error);
    expect((await receive()).status).toBe(400);
  }
});
