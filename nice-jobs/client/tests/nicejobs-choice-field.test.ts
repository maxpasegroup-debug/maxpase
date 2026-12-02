import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChoiceField } from "@client/components/ui/choice-field";

describe("workspace choice fields", () => {
  it.each([3, 305])("submits one form entry per selected item in a collection of %i", count => {
    const options = Array.from({ length: count }, (_, index) => ({ value: String(index), label: "Member " + index }));
    const html = renderToStaticMarkup(createElement(ChoiceField, {
      label: "Interviewers", name: "interviewerIds", options, multiple: true, defaultValue: ["2", "0"],
    }));
    const fields = html.match(/<input\b[^>]*name="interviewerIds"[^>]*>/g) ?? [];
    expect(fields).toHaveLength(2);
    expect(fields[0]).toContain('value="0"');
    expect(fields[1]).toContain('value="2"');
    expect(html).not.toMatch(/<select\b[^>]*name="interviewerIds"/);
  });
});
