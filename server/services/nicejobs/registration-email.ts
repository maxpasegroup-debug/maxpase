import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@server/models/db";
import { niceJobsLoginUrl } from "../portals/sites";
import { sendNiceJobsEmail } from "./resend-mail";

const minute = 60_000;
const deliverable = { status: "APPROVED", applicant: { status: { not: "ARCHIVED" } } } satisfies Prisma.NiceJobsRegistrationWhereInput;
export function createRegistrationMail(client: PrismaClient = prisma, env = process.env, transport = fetch, clock = () => new Date()) {
  async function processOne(userId: string) {
    if (!env.RESEND_API_KEY || !z.email().safeParse(env.NICEJOBS_AUTH_FROM).success) return;
    const now = clock();
    const row = await client.niceJobsRegistration.findUnique({ where: { userId, ...deliverable } });
    if (!row || !row.emailRecipient || !row.emailNextAttemptAt || row.emailNextAttemptAt > now) return;
    const delivery = { userId, emailGeneration: row.emailGeneration, emailProviderId: row.emailProviderId };
    const claimed = await client.niceJobsRegistration.updateMany({ where: { ...delivery, ...deliverable, emailNextAttemptAt: row.emailNextAttemptAt },
      data: { ...(!row.emailProviderId && { emailStatus: "SENDING" }), emailNextAttemptAt: new Date(now.getTime() + minute), emailFirstAttemptAt: row.emailFirstAttemptAt ?? now } });
    if (!claimed.count) return;
    if (row.emailProviderId) {
      // Delivery events are available to Resend keys with read permission.
      try {
        const response = await transport("https://api.resend.com/emails/" + encodeURIComponent(row.emailProviderId), {
          headers: { Authorization: "Bearer " + env.RESEND_API_KEY }, redirect: "error", signal: AbortSignal.timeout(8000)
        });
        if ([401, 403].includes(response.status)) {
          await client.niceJobsRegistration.updateMany({ where: delivery, data: { emailNextAttemptAt: null } });
          return;
        }
        if (!response.ok) throw new Error("Provider status unavailable");
        const { last_event } = z.object({ last_event: z.string().min(1).max(40) }).parse(await response.json());
        const pending = ["queued", "sent", "scheduled", "delivery_delayed"].includes(last_event);
        await client.niceJobsRegistration.updateMany({ where: delivery, data: { emailStatus: last_event.toUpperCase(),
          emailNextAttemptAt: pending ? new Date(now.getTime() + 15 * minute) : null } });
      } catch {
        await client.niceJobsRegistration.updateMany({ where: delivery, data: { emailNextAttemptAt: new Date(now.getTime() + 15 * minute) } });
      }
      return;
    }
    // After an ambiguous send, retries must stay inside the provider's 24-hour deduplication window.
    if (row.emailFirstAttemptAt && now.getTime() - row.emailFirstAttemptAt.getTime() >= 23 * 60 * minute) {
      await client.niceJobsRegistration.updateMany({ where: delivery, data: { emailStatus: "NEEDS_RECONCILIATION", emailNextAttemptAt: null } });
      return;
    }
    try {
      const key = "nicejobs-registration/" + userId + (row.emailGeneration ? "/" + row.emailGeneration : "");
      const id = await sendNiceJobsEmail({ to: [row.emailRecipient], subject: "Your NICEJOBS application is approved",
        text: `Your application status is Approved. Welcome to NICEJOBS! Sign in to your participant dashboard to review your profile and explore available opportunities.\n\n${niceJobsLoginUrl}`
      }, key, env, transport);
      await client.niceJobsRegistration.updateMany({ where: delivery, data: { emailProviderId: id, emailStatus: "SENT", emailSentAt: now, emailNextAttemptAt: new Date(now.getTime() + minute) } });
    } catch {
      await client.niceJobsRegistration.updateMany({ where: delivery, data: { emailStatus: "RETRYING", emailNextAttemptAt: new Date(now.getTime() + 2 * minute) } });
    }
  }
  async function drain() {
    if (!env.RESEND_API_KEY || !env.NICEJOBS_AUTH_FROM) return;
    const rows = await client.niceJobsRegistration.findMany({ where: { ...deliverable, emailNextAttemptAt: { lte: clock() } },
      orderBy: { emailNextAttemptAt: "asc" }, take: 20, select: { userId: true } });
    for (const row of rows) await processOne(row.userId);
  }
  return { processOne, drain };
}
export const registrationMail = createRegistrationMail();
export function startRegistrationMail() {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await registrationMail.drain(); }
    catch { console.warn("NICEJOBS registration email queue temporarily unavailable"); }
    finally { busy = false; }
  };
  const timer = setInterval(() => void tick(), minute);
  timer.unref();
  return timer;
}
