import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { mentorControl } from "@server/services/nicejobs/mentor-control";
import { practiceGuides } from "@server/services/nicejobs/participant-practice";
import { MentorWorkspace } from "@server/views/app/nicejobs/mentor-workspace";

vi.mock("@server/view-actions/ssr-function", () => ({ saveMentorScenario: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
afterEach(() => vi.restoreAllMocks());

const guide = { ...practiceGuides.aira, turns: [...practiceGuides.aira.turns], enabled: true };
const current = { guide, version: 2 };
const draft = { guide: { ...guide, enabled: false }, submitted: true, authorPersonId: "author" };
const staff = {
  personId: "author", mayEdit: true, mayReview: true, mayPublish: true,
  state: { current, previous: { guide, version: 1 }, draft, revision: 6 },
};
type Staff = NonNullable<Awaited<ReturnType<typeof mentorControl.read>>["staff"]>;

async function render(as: Staff) {
  vi.spyOn(mentorControl, "read").mockResolvedValue({ current, staff: as });
  const view = await MentorWorkspace({ userId: "staff", realm: "jobs", base: "/sites/jobs/gateway",
    query: { view: "mentor-control", companyId: "company", divisionId: "career", topic: "aira" } });
  return renderToStaticMarkup(view);
}

it("shows the submitted guide and the live availability separately to its author", async () => {
  const html = await render(staff);
  expect(html).toContain("A different reviewer must approve your submission.");
  expect(html).toContain("Available");
  expect(html).toContain("After publication, participant practice will be paused.");
  expect(html).toContain(guide.turns[0].guidance);
  expect(html).not.toContain('name="question0"');
  expect(html).not.toContain("Approve and publish");
  expect(html).not.toContain("Return for editing");
});

it("offers return and publish separately according to the independent reviewer’s access", async () => {
  const reviewer = { ...staff, personId: "reviewer" };
  expect(await render(reviewer)).toContain("Approve and publish");
  const limited = await render({ ...reviewer, mayPublish: false });
  expect(limited).toContain("Return for editing");
  expect(limited).not.toContain("Approve and publish");
});

it("preserves topic scope, round fields and restore availability in the editor", async () => {
  const html = await render({ ...staff, state: { ...staff.state, draft: null } });
  expect(html).toContain("companyId=company&amp;divisionId=career&amp;topic=nidus");
  for (let i = 0; i < guide.turns.length; i++) {
    expect(html).toContain('name="question' + i + '"');
    expect(html).toContain('name="guidance' + i + '"');
  }
  expect(html).toContain("Restore version 1 as a draft");
  expect(html).toContain("Save draft");
  expect(html).not.toContain("Submit for independent review");
});
