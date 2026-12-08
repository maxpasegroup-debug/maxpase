import { readRegistrationLinkToken } from "@server/services/auth/registration-email-link";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createResendOtpSender, niceJobsOtpEmail, type OtpDelivery } from "@server/services/auth/resend-otp";

const message: OtpDelivery = { id: "686da474-5781-4ec3-a123-c3cfb3d45258", email: "candidate@example.test", code: "482917", purpose: "REGISTER" };
const env = { NICEJOBS_EMAIL_AUTH_ENABLED: "true", RESEND_API_KEY: "isolated-test-key", NICEJOBS_AUTH_FROM: "noreply@example.test", NICEJOBS_OTP_SECRET: "isolated-secret-value-at-least-32-characters" };

describe("Nice Jobs OTP email", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("provides matching branded HTML and plain text with the real expiry", async () => {
    const content = await niceJobsOtpEmail(message, env.NICEJOBS_OTP_SECRET);
    expect(content.subject).toBe("Your Nice Jobs verification code");
    expect(content.text).toContain(message.code);
    expect(content.html).toContain(message.code);
    expect(content.html).toContain("10 minutes");
    const url = new URL(content.text.match(/https:\/\/[^\s]+/)![0]);
    expect(url.origin + url.pathname).toBe("https://nicejobs.online/login");
    expect(url.search).toBe("");
    expect(content.html).toContain(url.href);
    const token = new URLSearchParams(url.hash.slice(1)).get("verify")!;
    await expect(readRegistrationLinkToken(token, env.NICEJOBS_OTP_SECRET)).resolves.toEqual({ challengeId: message.id, code: message.code });
    await expect(readRegistrationLinkToken(token, "another-secret-at-least-32-characters")).rejects.toThrow();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + 601000);
      await expect(readRegistrationLinkToken(token, env.NICEJOBS_OTP_SECRET)).rejects.toThrow();
    } finally { vi.useRealTimers(); }
    expect(content.html).toContain("AIRA CAREER HUB");
    expect(content.html).toContain('role="presentation" width="100%"');
    expect(content.html).toContain("max-width:520px");
    expect(content.html).toContain("background:#ffffff");
    expect(content.html.split(message.code)).toHaveLength(2);
    expect(content.text).toContain("10 minutes");
    expect(content.html).toContain("Do not share");
    expect((await niceJobsOtpEmail({ ...message, purpose: "RESET_PIN" })).html).toContain("reset your PIN");
  });

  it.each(["http://localhost:3000", "https://nicejobs-production.up.railway.app"])("sends all code emails with public login links when hosted at %s", async origin => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_ORIGIN", origin);
    const transport = vi.fn<typeof fetch>(async () => Response.json({ id: "receipt" }));
    const send = createResendOtpSender({ ...env, APP_ORIGIN: origin }, transport);
    for (const purpose of ["REGISTER", "STAFF_INVITE", "LOGIN", "RESET", "RESET_PIN"] as const) {
      await send({ ...message, purpose });
      const { text, html }: { text: string; html: string } = JSON.parse(String(transport.mock.lastCall![1]!.body));
      expect(text.split("\n")).toContain("https://nicejobs.online/login");
      expect(html).toContain('href="https://nicejobs.online/login"');
      const htmlLinks = Array.from(html.matchAll(/href="([^"]+)"/g), match => match[1].replaceAll("&amp;", "&"));
      const textLinks = text.match(/https?:\/\/\S+/g);
      expect(textLinks).toEqual(htmlLinks);
      for (const href of htmlLinks) {
        const url = new URL(href);
        expect(url.origin + url.pathname).toBe("https://nicejobs.online/login");
      }
    }
  });

  it("rejects malformed codes and never sends them", async () => {
    const transport = vi.fn();
    await expect(createResendOtpSender(env, transport as unknown as typeof fetch)({ ...message, code: "<script>" })).rejects.toThrow();
    expect(transport).not.toHaveBeenCalled();
  });

  it("links the Director code to its invitation through the public login page", async () => {
    const invite = await niceJobsOtpEmail({ ...message, purpose: "STAFF_INVITE" });
    expect(invite.subject).toContain("Director");
    expect(invite.text).toContain("https://nicejobs.online/login?invite=" + message.id);
    expect(invite.html).toContain(`href="https://nicejobs.online/login?invite=${message.id}"`);
    expect(invite.text).not.toContain("method=email");
    expect(invite.text).toContain(message.code);
  });

  it("opens email-code activation for an email-only Director invitation", async () => {
    const invite = await niceJobsOtpEmail({ ...message, purpose: "STAFF_INVITE", verificationMethod: "EMAIL" });
    expect(invite.text).toContain("https://nicejobs.online/login?invite=" + message.id + "&method=email");
    expect(invite.html).toContain(`href="https://nicejobs.online/login?invite=${message.id}&amp;method=email"`);
  });

  it("sends HTML and text through the existing bounded Resend transport", async () => {
    const transport = vi.fn(async () => new Response(JSON.stringify({ id: "isolated-receipt" }), { status: 200 }));
    expect(await createResendOtpSender(env, transport as typeof fetch)(message)).toBe("isolated-receipt");
    const [, options] = transport.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(options.body));
    expect(body).toMatchObject({ from: env.NICEJOBS_AUTH_FROM, to: [message.email], subject: "Your Nice Jobs verification code" });
    expect(body.html).toContain(message.code);
    expect(body.text).toContain(message.code);
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });
});
