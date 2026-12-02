import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { FormPendingLabel, PendingLabel } from "@client/components/ui/pending-label";
import { SubmitButton } from "@client/components/ui/submit-button";

const status = vi.hoisted(() => vi.fn());
vi.mock("react-dom", async importOriginal => ({
  ...await importOriginal<typeof import("react-dom")>(), useFormStatus: status
}));

it("renders the HeroUI spinning ring alongside the pending button label", () => {
  const html = renderToStaticMarkup(createElement(PendingLabel, {}, "Saving…"));
  expect(html).toContain("Saving…");
  expect(html).toMatch(/<svg[^>]+animate-spin/);
  expect(html).toContain('aria-hidden="true"');
});

it("disables a pending submit and restores the action's own disabled state when idle", () => {
  function render(pending: boolean, isDisabled = false) {
    return renderToStaticMarkup(createElement(SubmitButton, {
      pending, isDisabled, pendingLabel: "Verifying…", children: "Verify email"
    }));
  }
  expect(render(true)).toContain('type="submit"');
  expect(render(true)).toMatch(/<button\b[^>]*\sdisabled=""/);
  expect(render(true)).toContain("Verifying…");
  expect(render(false, true)).toMatch(/<button\b[^>]*\sdisabled=""/);
  expect(render(false)).not.toMatch(/<button\b[^>]*\sdisabled=""/);
  expect(render(false)).toContain("Verify email");
});

it("shows the spinner only on the submitted operation in a multi-action form", () => {
  const data = new FormData();
  data.set("operation", "SAVE");
  status.mockReturnValue({ pending: true, data });
  const label = (operation: string) => renderToStaticMarkup(createElement(FormPendingLabel, { operation, children: "Continue" }));
  expect(label("SAVE")).toContain("animate-spin");
  expect(label("SUBMIT")).toBe("Continue");
  status.mockReturnValue({ pending: false, data: null });
  expect(label("SAVE")).toBe("Continue");
});
