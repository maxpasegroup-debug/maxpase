import { expect, it } from "vitest";
import { postingIssues, type PostingValues, type RoleFields } from "@client/app/app/nicejobs/posting-review";

const values: PostingValues = { companyName: "Campus", title: "Campus hiring", description: "Work with students.",
  engagement: "PART_TIME", workArrangement: "REMOTE", eligibility: "Open to graduates", location: "India", compensation: "Hourly" };
const role: RoleFields = { id: "mentor", title: "Mentor", incentive: "₹500", slots: "2", placement: "0", minimumCompletedLevels: "0", resources: [] };
const levels = [null, "OTHER", null, null, null];

it("allows partial drafts and links publication blockers to the role and employment fields", () => {
  const incomplete = { ...values, workArrangement: "PENDING", compensation: "" };
  const rows = [{...role, slots: "", incentive: ""}];
  expect(postingIssues("draft", incomplete, "area", rows, levels, [])).toEqual([]);
  expect(postingIssues("publish", incomplete, "area", rows, levels, []).map(issue => issue.field))
    .toEqual(["workArrangement", "compensation", "mentor-incentive", "mentor-slots"]);
  expect(postingIssues("publish", values, "area", [role], levels, [])).toEqual([]);
});

it("keeps level placement separate from eligibility and catches occupied slots", () => {
  const restricted = { ...role, minimumCompletedLevels: "3" };
  expect(postingIssues("publish", values, "area", [restricted], levels, [])).toEqual([]);
  expect(postingIssues("publish", values, "area", [{...role, placement: "2"}], levels, [])[0].field).toBe("mentor-level");
  expect(postingIssues("publish", values, "area", [{...role, placement: "3"}, {...role, id:"other", placement:"3"}], levels, [])).toHaveLength(2);
});

it("validates programme duration and the optional bonus for each role", () => {
  const fields = (amount: string, condition: string, duration: string, intent: "draft" | "publish" = "publish") =>
    postingIssues(intent, { ...values, durationAmount: duration }, "area", [{ ...role, bonusAmount: amount, bonusCondition: condition }], levels, []).map(issue => issue.field);
  expect(fields("125.50", "Complete the induction", "1")).toEqual([]);
  expect(fields("", "", "")).toEqual([]);
  expect(fields("0", "Complete the induction", "0.5")).toEqual(["durationAmount", "mentor-bonus"]);
  expect(fields("125.555", "Complete the induction", "1")).toEqual(["mentor-bonus"]);
  expect(fields("125", "", "1")).toEqual(["mentor-bonus-condition"]);
  expect(fields("125", "", "1", "draft")).toEqual([]);
});

it("requires a linked training resource to be available in the chosen business area", () => {
  const rows: RoleFields[] = [{...role, resources:[{ id:"link", kind:"library", title:"Mentoring", contentId:"guide", category:"Training material" }]}];
  const library = [{ id:"v2", contentId:"guide", title:"Mentoring", divisionId:"area" }];
  expect(postingIssues("publish", values, "area", rows, levels, library)).toEqual([]);
  expect(postingIssues("draft", values, "outside", rows, levels, library)[0].field).toBe("link-remove");
});
