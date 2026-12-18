import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { niceJobsControlGroups } from "../src/lib/nicejobs-control-navigation";
import { proxy } from "../src/proxy";

function request(path: string, host: string, method = "GET") {
  return new NextRequest("http://localhost" + path, { headers: { host }, method });
}

it.each([
  ["localhost:3001", "/sites/jobs/admin", "http://localhost:3001/sites/jobs/admin"],
  ["nicejobs.online", "/sites/jobs/admin", "https://nicejobs.online/admin"],
  ["www.nicejobs.online", "/admin", "https://www.nicejobs.online/admin"],
])("redirects every bookmarked workspace before rendering on %s", (host, base, destination) => {
  for (const group of niceJobsControlGroups) {
    for (const [view] of group.entries) {
      const result = proxy(request(base + "?view=" + view + "&companyId=co&tag=x&tag=y&_rsc=cache", host));
      expect(result.status).toBe(307);
      const jobTraining = ["onboarding", "my-reviews", "training-management", "content-management"].includes(view);
      expect(result.headers.get("location")).toBe(destination + "/workspaces/" + (jobTraining ? "templates?companyId=co" : view + "?companyId=co&tag=x&tag=y"));
    }
  }
});

it("opens Job postings without passing through old training records", () => {
  const result = proxy(request("/admin?view=training-management&reference=enrollment", "nicejobs.online", "HEAD"));
  expect(result.headers.get("location")).toBe("https://nicejobs.online/admin/workspaces/templates");
});

it("preserves message links without opening the resource library", () => {
  const result = proxy(request("/admin?view=knowledge-detail&kind=COMMUNICATION&versionId=message&search=old", "nicejobs.online"));
  expect(result.headers.get("location")).toBe("https://nicejobs.online/admin/workspaces/admin-communications?versionId=message");
});

it.each([
  ["/admin/workspaces/drafts?view=published", "GET"],
  ["/admin?view=published", "POST"],
  ["/admin?view=drafts&view=published", "GET"],
  ["/admin?view=unknown", "GET"],
  ["/gateway?view=published", "GET"],
])("leaves %s %s to its existing handler", (path, method) => {
  expect(proxy(request(path, "nicejobs.online", method)).headers.has("location")).toBe(false);
});

it("checks the portal host before redirecting an admin bookmark", () => {
  expect(proxy(request("/admin?view=published", "example.invalid")).status).toBe(404);
});
