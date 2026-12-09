import { beforeEach, expect, it, vi } from "vitest";
import { niceJobsAction } from "@server/view-actions/workforce";

const fakes = vi.hoisted(() => ({ submit: vi.fn(), portal: vi.fn(), redirect: vi.fn() }));
vi.mock("@server/view-actions/submit-form", () => ({ submitForm: fakes.submit }));
vi.mock("@server/services/portals/request", () => ({ requestPortal: fakes.portal }));
vi.mock("next/navigation", () => ({ redirect: fakes.redirect }));

function createForm() {
  const form = new FormData();
  form.set("realm", "jobs");
  form.set("operation", "create");
  form.set("openDraft", "1");
  return form;
}
beforeEach(() => { vi.resetAllMocks(); });

it.each(["/sites/jobs/gateway", "/gateway"])("opens a saved draft on its own portal at %s", async gateway => {
  const form = createForm();
  fakes.portal.mockResolvedValue({ paths: { gateway } });
  fakes.submit.mockResolvedValue({ success: "Draft saved", createdVersionId: "version-1" });
  await niceJobsAction({}, form);
  expect(fakes.submit).toHaveBeenCalledWith("workforce/nice-jobs", form);
  expect(fakes.redirect).toHaveBeenCalledWith(gateway + "?view=templates&versionId=version-1");
});

it("keeps the form open on a validation error or when the caller stays in its workspace", async () => {
  const form = createForm();
  fakes.submit.mockResolvedValueOnce({ error: "Already in use" });
  expect(await niceJobsAction({}, form)).toEqual({ error: "Already in use" });
  form.delete("openDraft");
  fakes.submit.mockResolvedValueOnce({ success: "Draft saved", createdVersionId: "version-2" });
  await niceJobsAction({}, form);
  expect(fakes.redirect).not.toHaveBeenCalled();
});

it.each(["drafts", "published"])("opens the admin %s list after saving the one-page form", async status => {
  const form = new FormData();
  form.set("operation", "admin-posting");
  form.set("realm", "jobs");
  fakes.portal.mockResolvedValue({ paths: { admin: "/sites/jobs/admin" } });
  fakes.submit.mockResolvedValue({ postingStatus: status, createdVersionId: "version-1" });
  await niceJobsAction({}, form);
  expect(fakes.redirect).toHaveBeenCalledWith("/sites/jobs/admin?view=" + status + "&savedJob=version-1");
});
