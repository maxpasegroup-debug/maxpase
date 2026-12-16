import { documentTheme as theme } from "../nicejobs/document-theme";
import { z } from "zod";
import { niceJobsLoginUrl } from "../portals/sites";
import { createRegistrationLinkToken } from "./registration-email-link";

export class EmailAuthUnavailable extends Error {
  constructor() { super("Email authentication is temporarily unavailable. Please try again later."); }
}
const settings = z.object({
  NICEJOBS_EMAIL_AUTH_ENABLED: z.literal("true"),
  RESEND_API_KEY: z.string().min(10),
  NICEJOBS_AUTH_FROM: z.email().max(254),
  NICEJOBS_OTP_SECRET: z.string().min(32).refine(value => !/replace-with|changeme|dev-only/i.test(value))
});
export function emailAuthSettings(env: Record<string, string | undefined> = process.env) {
  const result = settings.safeParse(env);
  if (!result.success) throw new EmailAuthUnavailable();
  return result.data;
}
export type OtpDelivery = { id: string; email: string; code: string; purpose: "LOGIN" | "RESET" | "REGISTER" | "RESET_PIN" | "STAFF_INVITE"; verificationMethod?: "EMAIL" };
export function directorActivationUrl(id: string, verificationMethod?: "EMAIL") {
  const query = new URLSearchParams({ invite: id });
  if (verificationMethod === "EMAIL") query.set("method", "email");
  return niceJobsLoginUrl + "?" + query;
}
export async function niceJobsOtpEmail(message: OtpDelivery, secret = process.env.NICEJOBS_OTP_SECRET ?? "") {
  if (!/^\d{6}$/.test(message.code)) throw new EmailAuthUnavailable();
  const staffAccess = message.verificationMethod === "EMAIL" ? "Nice Jobs administrator access" : "NICEJOBS Director access";
  const action = message.purpose === "STAFF_INVITE" ? "activate your " + staffAccess : message.purpose === "RESET_PIN" ? "reset your PIN" : message.purpose === "RESET" ? "reset your password" : message.purpose === "REGISTER" ? "verify your email" : "sign in";
  const subject = message.purpose === "STAFF_INVITE" ? "Activate your " + staffAccess : message.purpose === "RESET_PIN" ? "Reset your Nice Jobs PIN" : message.purpose === "RESET" ? "Reset your Nice Jobs password" : "Your Nice Jobs verification code";
  const text = `NICE JOBS\n\nUse ${message.code} to ${action}. This code expires in 10 minutes. Do not share it.\n\nIf you did not request this, ignore this email.`;
  const activationUrl = message.purpose === "REGISTER"
    ? niceJobsLoginUrl + "#verify=" + await createRegistrationLinkToken(message.id, message.code, secret)
    : message.purpose === "STAFF_INVITE" ? directorActivationUrl(message.id, message.verificationMethod) : "";
  const linkLabel = message.purpose === "REGISTER" ? "Verify email and sign in" : "Continue activation";
  const activationLink = activationUrl ? `<p style="margin:24px 0"><a href="${activationUrl.replaceAll("&", "&amp;")}" style="display:inline-block;background:${theme.primary};color:white;padding:12px 20px;line-height:20px;border-radius:10px;text-decoration:none;font-weight:700">${linkLabel}</a></p>` : "";
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nice Jobs verification</title></head>
<body style="margin:0;padding:0;background:${theme.canvas};color:${theme.ink};font-family:${theme.font}">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">Your Nice Jobs verification code expires in 10 minutes.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${theme.canvas};border-collapse:collapse"><tr><td align="center" style="padding:24px 16px 32px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:520px;border-collapse:separate;border-spacing:0;background:${theme.surface};border:1px solid ${theme.border};border-radius:18px;overflow:hidden">
      <tr><td style="padding:24px 32px;background:${theme.surface};border-bottom:4px solid ${theme.primary}">
        <img src="https://nicejobs.online/images/nicejobs-open-door.png" alt="NiceJobs" width="148" height="36" style="display:block;color:${theme.ink}">
        <p style="margin:6px 0 0;color:${theme.muted};font-size:11px;letter-spacing:1px;line-height:1.5">AIRA CAREER HUB</p>
      </td></tr>
      <tr><td style="padding:32px">
        <p style="margin:0 0 10px;color:${theme.primary};font-size:12px;font-weight:700;letter-spacing:1.2px;line-height:1.5">SECURE ACCOUNT ACCESS</p>
        <h1 style="margin:0 0 12px;color:${theme.ink};font-size:28px;font-weight:700;line-height:1.2">Your verification code</h1>
        <p style="margin:0 0 26px;color:${theme.muted};font-size:16px;line-height:1.6">Use this six-digit code to ${action}.</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:0;background:${theme.canvas};border:1px solid ${theme.border};border-radius:12px"><tr><td align="center" style="padding:20px 8px;color:${theme.navy};font-size:36px;font-weight:700;letter-spacing:7px;line-height:1.2;font-variant-numeric:tabular-nums">${message.code}</td></tr></table>
        ${activationLink}
        <p style="margin:16px 0;font-size:14px">Nice Jobs sign-in &middot; <a href="${niceJobsLoginUrl}">${niceJobsLoginUrl}</a></p>
        <p style="margin:22px 0 0;color:${theme.muted};font-size:14px;line-height:1.6"><strong style="color:${theme.navy}">Expires in 10 minutes.</strong> Do not share this code with anyone.</p>
      </td></tr>
      <tr><td style="padding:16px 32px 24px;background:${theme.tint};border-top:1px solid ${theme.border}">
        <p style="margin:0;color:${theme.muted};font-size:13px;line-height:1.6">Did not request this code? You can safely ignore this email. Your account will not change.</p>
      </td></tr>
    </table>
    <p style="margin:18px 0 0;color:${theme.muted};font-size:12px;line-height:1.5">Nice Jobs &middot; AIRA Career Hub</p>
  </td></tr></table>
</body></html>`;
  const actionText = activationUrl ? `\n\n${linkLabel}\n${activationUrl}` : "";
  return { subject, text: text + actionText + `\n\nNice Jobs sign-in\n${niceJobsLoginUrl}`, html };
}
export function createResendOtpSender(env: Record<string, string | undefined> = process.env, transport: typeof fetch = fetch) {
  return async (message: OtpDelivery) => {
    const config = emailAuthSettings(env);
    const content = await niceJobsOtpEmail(message, config.NICEJOBS_OTP_SECRET);
    try {
      const response = await transport("https://api.resend.com/emails", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${config.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `nicejobs-otp/${message.id}` },
        body: JSON.stringify({ from: config.NICEJOBS_AUTH_FROM, to: [message.email], ...content })
      });
      if (!response.ok) throw new EmailAuthUnavailable();
      const receipt = z.object({ id: z.string().min(1).max(200) }).parse(await response.json());
      return receipt.id;
    } catch { throw new EmailAuthUnavailable(); }
  };
}
export function createResendPinNoticeSender(env: Record<string, string | undefined> = process.env, transport: typeof fetch = fetch) {
  return async (id: string, email: string) => {
    const config = emailAuthSettings(env);
    try {
      const response = await transport("https://api.resend.com/emails", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${config.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `nicejobs-pin-changed/${id}` },
        body: JSON.stringify({ from: config.NICEJOBS_AUTH_FROM, to: [email], subject: "Your Nice Jobs PIN changed", text: "Your Nice Jobs PIN was changed. If this was not you, contact Nice Jobs support immediately." })
      });
      if (!response.ok) throw new EmailAuthUnavailable();
    } catch { throw new EmailAuthUnavailable(); }
  };
}
