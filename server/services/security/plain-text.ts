import sanitizeHtml from "sanitize-html";
import { decodeXML } from "entities";
import { z } from "zod";

const blockTags = ["p", "div", "li", "br"];

// Authoring fields store plain text. Keep paragraph breaks from pasted HTML, discard
// attributes and embedded documents, and decode the sanitizer's escaped text once.
export function sanitizePlainText(value: string): string {
  if (!value.includes("<")) return value.trim();
  // In prose such as "x<y is true", an unfinished tag is a literal comparison.
  const source = value.replace(/<(?=[a-z][^<>]*(?:<|$))/gi, "&lt;");
  const fragment = sanitizeHtml(source, {
    allowedTags: blockTags,
    allowedAttributes: {},
    nonTextTags: ["script", "style", "textarea", "option", "iframe", "object", "template", "svg", "math"]
  });
  const text = fragment.replace(/<br\s*\/?>|<\/(?:p|div|li)>/g, "\n").replace(/<(?:p|div|li)>/g, "");
  return decodeXML(text).trim();
}

export function plainText(max: number, min = 0) {
  return z.string().max(max).transform(sanitizePlainText).pipe(z.string().min(min).max(max));
}
