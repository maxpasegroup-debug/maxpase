import "server-only";
import { request } from "node:http";
import { text } from "node:stream/consumers";
import { headers, cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { signFormRequest } from "../services/security/form-transport";
import { validCsrf } from "../services/security/csrf";
import { validateActionOrigin } from "../services/security/origin";
import { parseSetCookie } from "@edge-runtime/cookies";
import { jobsWorkspaceHeader } from "../services/portals/jobs-workspace";

// Only the configured listener can receive session cookies or signed command proofs.
async function backendRequest(path: string, method: "POST" | "PATCH", body: string, contentType: string,
  csrf: unknown, internalForm: boolean) {
  const incoming = await headers();
  const jar = await cookies();
  validateActionOrigin(incoming.get("origin"), incoming.get("host"));
  const workspace = incoming.get(jobsWorkspaceHeader) === "admin" ? "admin" : "participant";
  if (!validCsrf(jar, csrf, workspace) || typeof csrf !== "string") throw new Error("Refresh this page and try again.");
  if (internalForm && workspace === "admin") path = path.replace("/api/jobs/forms/", "/api/jobs/admin/forms/");

  const forwarded: Record<string, string> = { "content-type": contentType };
  for (const key of ["host", "origin", "cookie"]) {
    const value = incoming.get(key);
    if (value) forwarded[key] = value;
  }
  const origin = process.env.NICEJOBS_INTERNAL_ORIGIN ??
    (process.env.NODE_ENV === "development" ? `http://127.0.0.1:${process.env.PORT ?? 3000}` : undefined);
  const endpoint = new URL(path, origin);
  if (internalForm) forwarded["x-nicejobs-form-proof"] = await signFormRequest(endpoint.pathname);
  else forwarded["x-csrf-token"] = csrf;

  const response = await new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
    const req = request(endpoint, { method, headers: forwarded, signal: AbortSignal.timeout(internalForm ? 90_000 : 15_000) }, resolve);
    req.on("error", reject);
    req.end(body);
  });
  const payload = await text(response);
  for (const raw of response.headers["set-cookie"] ?? []) {
    const cookie = parseSetCookie(raw);
    if (cookie) jar.set(cookie);
  }
  return { response, payload };
}

export async function sendPlayback<T>(method: "POST" | "PATCH", csrf: string, data: Record<string, string | number>) {
  const { response, payload } = await backendRequest("/intro-session", method, JSON.stringify(data), "application/json", csrf, false);
  if (response.statusCode !== 200) {
    const failure: { error?: string } = JSON.parse(payload);
    return { ok: false, error: failure.error ?? "Playback is unavailable. Please try again." } as const;
  }
  return { ok: true, data: JSON.parse(payload) as T } as const;
}

export async function sendForm<T>(command: string, data: FormData): Promise<{ state: T; destination?: string }> {
  const body = new URLSearchParams();
  for (const [key, value] of data) {
    if (typeof value !== "string") throw new Error("Use the content upload endpoint for files");
    if (key !== "_csrf") body.append(key, value);
  }
  const { response, payload } = await backendRequest(`/api/jobs/forms/${command}`, "POST", body.toString(),
    "application/x-www-form-urlencoded", data.get("_csrf"), true);
  if (response.statusCode === 404) notFound();
  if (response.statusCode !== 200 && response.statusCode !== 303) throw new Error("The server could not process this form");
  const result = JSON.parse(payload) as { state: T; revalidate: string[] };
  for (const path of result.revalidate) revalidatePath(path);
  if (result.revalidate.includes("/sites/jobs/gateway")) {
    revalidatePath("/sites/jobs/admin");
    revalidatePath("/admin");
  }
  return { state: result.state, destination: response.statusCode === 303 ? response.headers.location : undefined };
}

export async function submitForm<T>(command: string, data: FormData): Promise<T> {
  const result = await sendForm<T>(command, data);
  if (result.destination) redirect(result.destination);
  return result.state;
}
