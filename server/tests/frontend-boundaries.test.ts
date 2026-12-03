import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Form } from "@client/components/ui/form";
import { CsrfContext } from "@client/components/ui/csrf";
import { navigationHref } from "@server/services/security/urls";
import { plainText } from "@server/services/security/plain-text";
import { applicantRegistrationInput } from "@server/services/nicejobs/applicant-access";
import { readVisionMetadata, visionInput } from "@server/services/nicejobs/candidate-vision";
import { preOfferConfiguration } from "@server/services/nicejobs/pre-offer-input";
import { knowledgePayload } from "@server/services/nicejobs/knowledge-input";
import { opportunityConfiguration } from "@server/services/nicejobs/opportunity-configuration";

describe("shared forms and content", () => {
  it("includes one CSRF field on writes and keeps it out of search URLs", () => {
    const form = (method: "get" | "post") => renderToStaticMarkup(createElement(CsrfContext.Provider, { value: "test-token" }, createElement(Form, { method })));
    expect(form("post").match(/name="_csrf"/g)).toHaveLength(1);
    expect(form("get")).not.toContain("_csrf");
  });

  it("stores readable paragraphs and validates the resulting text", () => {
    const text = "<p>R&amp;D</p><div>2 &lt; 5<br>தமிழ்</div>";
    expect(plainText(120, 2).parse(text)).toBe("R&D\n2 < 5\nதமிழ்");
    expect(plainText(40).parse("  €5 < €10 & growing  ")).toBe("€5 < €10 & growing");
    expect(plainText(80).parse("If x<y then <b>proceed</b>")).toBe("If x<y then proceed");
    const saved = visionInput.parse({ outcome: "<p>Study &lt;b&gt; tags</p>", reason: "", nextStep: "Read the guide" });
    expect(saved.outcome).toBe("Study <b> tags");
    expect(readVisionMetadata(JSON.stringify({ niceJobsVision: saved }))).toEqual(saved);
    expect(plainText(40, 1).safeParse("<b></b>").success).toBe(false);
    expect(applicantRegistrationInput.shape.displayName.parse("<b>María</b>")).toBe("María");
    expect(knowledgePayload.shape.body.parse("<style>body{}</style>Hello")).toBe("Hello");
  });

  it("accepts navigation and contact links and suppresses invalid destinations", () => {
    expect(knowledgePayload.shape.url.safeParse("abc").success).toBe(false);
    expect(preOfferConfiguration.shape.videoUrl.safeParse("abc").success).toBe(false);
    const referral = opportunityConfiguration.shape.referral.unwrap().shape.destination;
    expect(referral.safeParse("abc").success).toBe(false);
    expect(referral.safeParse("https://example.org/jobs?ref=existing").success).toBe(false);
    expect(referral.safeParse("https://example.org/jobs?language=en").success).toBe(true);
    for (const value of ["/signup?intro=1", "#contact", "https://example.org/jobs", "mailto:team@example.org", "tel:+123456789"]) {
      expect(navigationHref(value)).toBe(value);
    }
    for (const value of ["data:text/plain,test", "//example.org", "https://user@example.org", "a\\b", "ab\tcd"]) {
      expect(navigationHref(value)).toBeUndefined();
    }
  });
});

it("accepts local orientation recordings only from the development media directory", () => {
  const field = preOfferConfiguration.shape.videoUrl;
  const video = "http://localhost:3000/images/local-training/aira-orientation.mp4";
  try {
    vi.stubEnv("NODE_ENV", "development");
    expect(field.safeParse(video).success).toBe(true);
    expect(field.safeParse(video.replace("localhost", "example.org")).success).toBe(false);
    expect(field.safeParse(video.replace("/local-training/", "/other/")).success).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    expect(field.safeParse(video).success).toBe(false);
    expect(field.safeParse("https://example.org/role.mp4").success).toBe(true);
  } finally {
    vi.unstubAllEnvs();
  }
});
