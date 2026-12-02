"use server";

import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { participantCommand } from "@server/services/demo/participant-command";
import { allowDemo, demoCookie, demoDestination, demoGateway, validDemoId } from "@server/services/demo/access";
import { defaultDemoMonth } from "@server/services/demo/month";
import { validateActionOrigin } from "@server/services/security/origin";
import { validCsrf } from "@server/services/security/csrf";
import type { ScenarioId } from "@demo/scenarios";

const cookieOptions = { path: demoGateway, httpOnly: true, sameSite: "strict" as const };
async function requestData(form: FormData) {
  const h = await headers();
  const host = h.get("host");
  if (!allowDemo(host)) notFound();
  validateActionOrigin(h.get("origin"), host);
  const jar = await cookies();
  if (!validCsrf(jar, form.get("_csrf"))) throw new Error("Refresh the page and try again.");
  return { jar, dest: demoDestination(form.get("returnTo") ?? h.get("referer"), host) };
}

async function scenarioId(value: FormDataEntryValue | null): Promise<ScenarioId> {
  const { defaultScenario, scenarios } = await import("@demo/scenarios");
  if (!value) return defaultScenario;
  const option = scenarios.find(row => row.id === value);
  if (!option) throw new Error("Unknown demo scenario");
  return option.id;
}

export async function enterDemoAction(form: FormData) {
  const { jar } = await requestData(form);
  const { createDemoSession } = await import("@server/services/demo/storage");
  const id = createDemoSession(await scenarioId(form.get("scenario")), defaultDemoMonth());
  jar.set(demoCookie, id, { ...cookieOptions, maxAge: 30 * 86400 });
  redirect(demoGateway + "?view=journey-map");
}

export async function exitDemoAction(form: FormData) {
  const { jar } = await requestData(form);
  jar.set(demoCookie, "", { ...cookieOptions, maxAge: 0 });
  jar.set("nicejobs_demo_notice", "", { ...cookieOptions, maxAge: 0 });
  redirect("/sites/jobs");
}

export async function demoCommandAction(form: FormData) {
  const { jar, dest } = await requestData(form);
  const id = jar.get(demoCookie)?.value;
  if (!validDemoId(id)) redirect(demoGateway + "?demo=rahul");
  const { changeDemoSession, DemoConflict } = await import("@server/services/demo/storage");
  const { DemoRuleError } = await import("@demo/engine");
  const revision = Number(form.get("revision"));
  let message: string;
  let ok = false;
  try {
    if (!Number.isSafeInteger(revision) || revision < 1) throw new DemoConflict();
    if (form.has("scenario")) {
      changeDemoSession(id, revision, { scenario: await scenarioId(form.get("scenario")), month: defaultDemoMonth() });
      message = "Demo scenario loaded.";
    } else {
      changeDemoSession(id, revision, { command: participantCommand(form) });
      message = "Demo progress saved.";
    }
    ok = true;
  } catch (error) {
    message = error instanceof DemoConflict ? "The demo changed in another tab. Review the latest state and try again." :
      error instanceof DemoRuleError ? error.message : "The demo could not save that change. Check the form and try again.";
  }
  const nonce = randomUUID();
  jar.set("nicejobs_demo_notice", JSON.stringify({ nonce, message, ok }), { ...cookieOptions, maxAge: 120 });
  revalidatePath(demoGateway);
  redirect(dest + (dest.includes("?") ? "&" : "?") + "demoNotice=" + nonce);
}
