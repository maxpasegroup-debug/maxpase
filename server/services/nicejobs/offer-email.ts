import { z } from "zod";
import { niceJobsOrigin } from "../portals/sites";

type OfferMail = { reference: string; recipient: string; html: string; pdf?: Buffer; accepted?: boolean };

export async function sendOfferEmail(mail: OfferMail, env = process.env, transport = fetch) {
  if (!env.RESEND_API_KEY || !z.email().safeParse(env.NICEJOBS_AUTH_FROM).success) {
    throw new Error("Offer email sender unavailable");
  }
  const response = await transport("https://api.resend.com/emails", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `nicejobs-offer${mail.accepted ? "-accepted" : ""}/${mail.reference}` },
    body: JSON.stringify({ from: env.NICEJOBS_AUTH_FROM, to: [mail.recipient], subject: mail.accepted ? "Your accepted NICEJOBS agreement" : "Your NICEJOBS offer letter",
      text: mail.accepted ? "Your electronically accepted agreement is attached. A copy is also available in your NICEJOBS account." : `Your offer letter from NICEJOBS is attached. Sign in at ${niceJobsOrigin(env.APP_ORIGIN)}/login to review the offer and policies.`,
      attachments: [{ filename: `NICEJOBS-offer-${mail.reference}.${mail.pdf ? "pdf" : "html"}`, content: (mail.pdf ?? Buffer.from(mail.html)).toString("base64") }]
    })
  });
  if (!response.ok) throw new Error("Offer email provider unavailable");
  return z.object({ id: z.string().min(1).max(200) }).parse(await response.json()).id;
}
