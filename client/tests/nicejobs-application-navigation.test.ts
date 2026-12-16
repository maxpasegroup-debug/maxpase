import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { proxy } from "../src/proxy";
import { participantWorkspaceHref } from "../src/lib/job-application-navigation";

it.each([
  ["localhost:3001", "/sites/jobs/gateway", "http://localhost:3001/sites/jobs/gateway"],
  ["nicejobs.online", "/gateway", "https://nicejobs.online/gateway"],
])("resolves a bookmarked job and role to the same destination as its Apply link on %s", (host, base, destination) => {
  const query = new URLSearchParams({ view: "apply", versionId: "p1", postingRoleId: "r1", divisionId: "area", _rsc: "test" });
  const request = new NextRequest("http://localhost" + base + "?" + query, { headers: { host } });
  const response = proxy(request);
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(destination + "/apply/p1/r1?divisionId=area");
  expect(participantWorkspaceHref(base, query)).toBe(base + "/apply/p1/r1?divisionId=area");
});

it.each(["view=earnings-overview", "view=apply", "view=apply&versionId=p1&reference=draft"])("preserves the existing destination for %s", query => {
  expect(participantWorkspaceHref("/gateway", new URLSearchParams(query))).toBe("/gateway?" + query);
});
