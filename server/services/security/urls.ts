// Shared by browser navigation and server validation of stored resource links.
export function navigationHref(value?: string): string | undefined {
  if (!value || value !== value.trim() || value.startsWith("//") || value.includes("\\") || /\p{Cc}/u.test(value)) return;
  try {
    const url = new URL(value, "https://nicejobs.online");
    if (["http:", "https:", "mailto:", "tel:"].includes(url.protocol) && !url.username && !url.password) return value;
  } catch { /* An invalid stored address renders as an unavailable link. */ }
}

export function isHttpsResource(value: string): boolean {
  return value.toLowerCase().startsWith("https://") && navigationHref(value) !== undefined;
}
