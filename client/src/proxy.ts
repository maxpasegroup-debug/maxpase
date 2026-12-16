import { NextResponse, type NextRequest } from "next/server";
import { localHost, siteByHost } from "@server/services/portals/sites";
import { portalViewPath } from "@server/http/view-middleware";
import { randomBytes } from "node:crypto";
import { csrfCookie, validSeed } from "@server/services/security/csrf";
import { jobsWorkspaceForPath, jobsWorkspaceHeader } from "@server/services/portals/jobs-workspace";
import { niceJobsAdminWorkspaceHref, niceJobsControlGroup } from "@client/lib/nicejobs-control-navigation";
import { trainingDestination } from "@client/lib/nicejobs-training-navigation";
import { selectedJobPath } from "@client/lib/job-application-navigation";

const backendPath =
  /^\/(?:sites\/jobs\/)?(?:admin\/)?(?:content|intro-media|intro-media-draft|intro-session|intro-video|offers)(?:\/|$)/;
function pageResponse(
  request: NextRequest,
  headers: Headers,
  destination?: URL,
) {
  const issue =
    request.method === "GET" &&
    !validSeed(request.cookies.get(csrfCookie)?.value);
  const seed = issue ? randomBytes(32).toString("hex") : undefined;
  if (seed) {
    request.cookies.set(csrfCookie, seed);
    headers.set("cookie", request.cookies.toString());
  }
  const options = { request: { headers } };
  const response = destination
    ? NextResponse.rewrite(destination, options)
    : NextResponse.next(options);
  response.headers.set("Cache-Control", "private, no-store");
  if (seed)
    response.cookies.set(csrfCookie, seed, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  return response;
}

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(jobsWorkspaceHeader, jobsWorkspaceForPath(request.nextUrl.pathname));
  const host = headers.get("host");
  if (!host && request.nextUrl.pathname.startsWith("/images/")) {
    return NextResponse.next();
  }
  if (!host || (!localHost(host) && siteByHost(host)?.id !== "jobs")) {
    return new NextResponse(null, { status: 404 });
  }
  if ((request.method === "GET" || request.method === "HEAD") &&
      /^\/(?:sites\/jobs\/)?gateway\/?$/.test(request.nextUrl.pathname)) {
    const local = localHost(host);
    const target = selectedJobPath(local ? "/sites/jobs/gateway" : "/gateway", request.nextUrl.searchParams);
    if (target) {
      const origin = local ? request.nextUrl.protocol + "//" + host : "https://" + host;
      return NextResponse.redirect(new URL(target, origin), { status: 307, headers: { "Cache-Control": "private, no-store" } });
    }
  }
  // Route bookmarked links and GET filters before Next streams the shared admin page.
  if ((request.method === "GET" || request.method === "HEAD") &&
      /^\/(?:sites\/jobs\/)?admin\/?$/.test(request.nextUrl.pathname)) {
    const params = request.nextUrl.searchParams;
    const views = params.getAll("view");
    if (views.length === 1 && niceJobsControlGroup(views[0])) {
      const view = trainingDestination(views[0], Object.fromEntries(params));
      const local = localHost(host);
      const base = local ? "/sites/jobs/admin" : "/admin";
      const location = niceJobsAdminWorkspaceHref(base, view, params);
      const origin = local ? request.nextUrl.protocol + "//" + host : "https://" + host;
      return NextResponse.redirect(new URL(location, origin), { status: 307, headers: { "Cache-Control": "private, no-store" } });
    }
  }
  if (
    request.nextUrl.pathname.startsWith("/images/") ||
    request.nextUrl.pathname === "/favicon.ico"
  )
    return NextResponse.next();
  if (process.env.NODE_ENV !== "development")
    return pageResponse(request, headers);
  headers.delete("x-maxpase-portal-context");
  headers.set("x-forwarded-host", host);
  headers.set("x-maxpase-portal", "jobs");

  const url = new URL(request.url);
  const path = url.pathname;
  const legacyLogin = path === "/boss/login" || path === "/staff/login";
  const legacyGateway =
    path === "/app/boss/nicejobs" || path === "/app/nicejobs";
  const api =
    path.startsWith("/api/") ||
    backendPath.test(path) ||
    path.startsWith("/app/nicejobs/offers/");
  if (api || legacyLogin || legacyGateway) {
    url.pathname = "/api/jobs-backend";
    return NextResponse.rewrite(url, { request: { headers } });
  }

  const destination = portalViewPath(path, request.method === "GET" && !!request.headers.get("accept")?.includes("text/html"));
  if (!destination) return new NextResponse(null, { status: 404 });
  if (destination === path) return pageResponse(request, headers);
  url.pathname = destination;
  return pageResponse(request, headers, url);
}

export const config = { matcher: ["/((?!_next/).*)"] };
