import { sendNiceJobsEmail } from "./resend-mail";
import { niceJobsLoginUrl } from "../portals/sites";

type OfferMail = { reference: string; recipient: string; html: string; pdf?: Buffer; accepted?: boolean };

export async function sendOfferEmail(mail: OfferMail, env = process.env, transport = fetch) {
  return sendNiceJobsEmail({ to: [mail.recipient], subject: mail.accepted ? "Your accepted NICEJOBS agreement" : "Your NICEJOBS offer letter",
      text: mail.accepted ? "Your electronically accepted agreement is attached. A copy is also available in your NICEJOBS account." : `Your offer letter from NICEJOBS is attached. Sign in at ${niceJobsLoginUrl} to review the offer and policies.`,
      attachments: [{ filename: `NICEJOBS-offer-${mail.reference}.${mail.pdf ? "pdf" : "html"}`, content: (mail.pdf ?? Buffer.from(mail.html)).toString("base64") }]
  }, `nicejobs-offer${mail.accepted ? "-accepted" : ""}/${mail.reference}`, env, transport);
}
