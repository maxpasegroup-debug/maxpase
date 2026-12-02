import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ProfileApplicationChart } from "@server/views/app/nicejobs/profile-application-chart";

const list = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/applications", async importOriginal => {
  const actual = await importOriginal<typeof import("@server/services/nicejobs/applications")>();
  return { ...actual, applicationService: { ...actual.applicationService, list } };
});

it("counts each recent application once and identifies a limited preview", async () => {
  const statuses = [...Array(20).fill("DRAFT"), "ORIENTATION_INVITED", "APPROVED", "OFFER_ACCEPTED", "OFFER_DECLINED", "WITHDRAWN"];
  list.mockResolvedValueOnce({ records: statuses.map(status => ({ status })), hasMore: true });
  const html = renderToStaticMarkup(await ProfileApplicationChart({ userId: "participant" }));
  expect(list).toHaveBeenCalledWith("participant", true, { recent: true, limit: 25 });
  expect(html).toContain("Drafts</dt><dd>20");
  expect(html).toContain("In progress</dt><dd>2");
  expect(html).toContain("Offers</dt><dd>1");
  expect(html).toContain("Closed</dt><dd>2");
  expect(html).toContain("25 most recent applications");
});
