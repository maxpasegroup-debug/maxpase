import { z } from "zod";

type Message = { to: string[]; subject: string; text: string; attachments?: { filename: string; content: string }[] };

export async function sendNiceJobsEmail(message: Message, key: string, env = process.env, transport = fetch) {
  if (!env.RESEND_API_KEY || !z.email().safeParse(env.NICEJOBS_AUTH_FROM).success) throw new Error("Email sender unavailable");
  const response = await transport("https://api.resend.com/emails", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify({ from: env.NICEJOBS_AUTH_FROM, ...message })
  });
  if (!response.ok) throw new Error("Email provider unavailable");
  return z.object({ id: z.string().min(1).max(200) }).parse(await response.json()).id;
}
