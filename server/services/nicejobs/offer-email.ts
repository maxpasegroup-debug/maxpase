import { sendNiceJobsEmail } from "./resend-mail";

type OfferMail = { reference: string; recipient: string; pdf: Buffer; accepted?: boolean };

export async function sendOfferEmail(mail: OfferMail, env = process.env, transport = fetch) {
  return sendNiceJobsEmail({ to: [mail.recipient], subject: mail.accepted ? "Your accepted NICEJOBS agreement" : "Your NICEJOBS offer letter",
      text: mail.accepted ? "A copy of your previously accepted agreement is attached." : "Your NICEJOBS offer letter is attached for your records.",
      attachments: [{ filename: `NICEJOBS-offer-${mail.reference}.pdf`, content: mail.pdf.toString("base64") }]
  }, `nicejobs-offer${mail.accepted ? "-accepted" : ""}/${mail.reference}`, env, transport);
}
