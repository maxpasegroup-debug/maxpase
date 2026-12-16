import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { SixDigitField } from "@client/components/ui/form-fields";

it("exposes one labelled verification field with six visual slots and preserves leading zeroes", () => {
  const html = renderToStaticMarkup(createElement(SixDigitField, {
    id: "verification", label: "Email code", name: "code", value: "001234", onValueChange: () => {},
    description: "From your verification email", isRequired: true,
  }));
  expect(html.match(/<input\b/g)).toHaveLength(1);
  expect(html.match(/aria-hidden="true"/g)).toHaveLength(6);
  for (const part of ['for="verification"', 'name="code"', 'autoComplete="one-time-code"', 'pattern="[0-9]{6}"',
    'value="001234"', 'aria-describedby="verification-help"', 'required=""']) expect(html).toContain(part);
});

it("masks every PIN slot and associates the validation error with the password field", () => {
  const html = renderToStaticMarkup(createElement(SixDigitField, {
    id: "confirm", label: "Confirm PIN", name: "confirmPin", type: "password", autoComplete: "new-password",
    value: "001234", onValueChange: () => {}, isInvalid: true, errorMessage: "PINs do not match.",
  }));
  expect(html.match(/>•<\/span>/g)).toHaveLength(6);
  expect(html).not.toMatch(/>[0-9]<\/span>/);
  for (const part of ['type="password"', 'autoComplete="new-password"', 'aria-invalid="true"', 'aria-describedby="confirm-error"']) {
    expect(html).toContain(part);
  }
});
