"use server";

import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { jobsWorkspaceHeader } from "@server/services/portals/jobs-workspace";
import { validCsrf } from "@server/services/security/csrf";
import { validateActionOrigin } from "@server/services/security/origin";
import { localPbaDemo, pbaDemoPath, pbaReceiptCookie, type PbaEntryMethod } from "@server/services/demo/pba-template";
import { demoGateway } from "@server/services/demo/access";
import { pbaApplicationInput, pbaAdvisorActor, pbaDemoAdmin, PbaReviewError, withPbaDemo } from "@server/services/demo/pba-admissions";

export type PbaFormState = { error?: string };

export async function submitPbaDemo(referral: string | null, method: PbaEntryMethod, _state: PbaFormState, form: FormData): Promise<PbaFormState> {
  const h = await headers();
  const host = h.get("host");
  if (!localPbaDemo(host)) notFound();
  validateActionOrigin(h.get("origin"), host);
  const jar = await cookies();
  const workspace = h.get(jobsWorkspaceHeader) === "admin" ? "admin" : "participant";
  if ((method === "admin") !== (workspace === "admin") || !validCsrf(jar, form.get("_csrf"), workspace)) return { error: "Refresh this page and try submitting again." };
  let entry: { method: "advisor" | "admin"; actor: string } | undefined;
  if (method === "advisor" || method === "admin") {
    const actor = method === "advisor" ? await pbaAdvisorActor(host) : await pbaDemoAdmin();
    if (!actor) return { error: method === "advisor" ? "An active Academic Advisor assignment is required to enter a student application."
      : "Sign in as the admissions admin to enter an application." };
    entry = { method, actor };
  } else if (method !== "student") return { error: "Reopen the application form and try again." };
  const advisor = method === "admin" ? String(form.get("advisorCode") ?? "").trim().toUpperCase() || null : method === "student" ? referral : null;
  const input = pbaApplicationInput.safeParse({
    fullName: form.get("fullName"), mobile: form.get("mobile"), email: String(form.get("email") ?? "").trim(),
    callTime: form.get("callTime"), consent: form.get("consent"), referral: advisor
  });
  if (!input.success) {
    const field = input.error.issues[0].path[0];
    const messages: Record<string, string> = {
      fullName: "Enter your full name.", mobile: "Enter a valid mobile number. Include the country code for numbers outside India.",
      email: "Check your email address or leave it blank.", callTime: "Choose your preferred time for a call.",
      consent: "Please confirm contact permission.", referral: "Check the demo advisor code."
    };
    return { error: messages[String(field)] ?? "Check your application details and try again." };
  }
  try {
    const created = withPbaDemo(host, store => store.apply(input.data, entry));
    if (entry && !created) return { error: "There is already a PBA application for this mobile number." };
  } catch (error) {
    if (error instanceof PbaReviewError) return { error: error.message };
    return { error: "We couldn’t save your application. Please try again." };
  }
  const firstName = input.data.fullName.split(/\s+/)[0];
  const receipt = randomUUID();
  const dashboard = method === "admin" ? "/sites/jobs/admin" : demoGateway;
  jar.set(pbaReceiptCookie, JSON.stringify({ receipt, firstName, actor: entry?.actor }), {
    httpOnly: true, sameSite: "lax", path: entry ? dashboard : pbaDemoPath, maxAge: 300
  });
  if (entry) {
    revalidatePath(dashboard);
    const destination = method === "advisor" ? "admission-tracker" : "admissions";
    const section = method === "advisor" ? "pba-entry" : "pba-demo";
    redirect(dashboard + "?view=" + destination + "&pbaEntry=manual&pbaSaved=" + receipt + "#" + section);
  }
  redirect(pbaDemoPath + "?received=" + receipt);
}
