import { expect, it } from "vitest";
import { practiceGuides } from "@server/services/nicejobs/participant-practice";
import { reviseMentorScenario, type MentorGuide } from "@server/services/nicejobs/mentor-control";

const guide: MentorGuide = { ...practiceGuides.communication, turns: [...practiceGuides.communication.turns], enabled: true };
const initial = { revision: 0, current: { version: 0, guide }, previous: null, draft: null };
it("publishes a previewed change through independent review and restores its prior version as a draft", () => {
  const topic = "communication";
  const draft = reviseMentorScenario(initial, { topic, revision: 0, operation: "SAVE", guide: { ...guide, enabled: false } }, "author");
  expect(draft.current.guide.enabled).toBe(true);
  const submitted = reviseMentorScenario(draft, { topic, revision: 1, operation: "SUBMIT" }, "author");
  expect(() => reviseMentorScenario(submitted, {topic, revision: 2, operation: "PUBLISH"}, "author")).toThrow(/independent/);
  expect(() => reviseMentorScenario(submitted, {topic, revision: 1, operation: "PUBLISH"}, "reviewer")).toThrow(/changed/);
  const result = reviseMentorScenario(submitted, {topic, revision: 2, operation: "PUBLISH"}, "reviewer");
  expect(result.current).toMatchObject({ version: 1, guide: { enabled: false } });
  const restored = reviseMentorScenario(result, {topic, revision: 3, operation: "RESTORE"}, "author");
  expect(restored.draft?.guide.enabled).toBe(true);
  expect(restored.current.guide.enabled).toBe(false);
});
