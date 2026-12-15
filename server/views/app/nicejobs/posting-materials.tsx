import { Anchor } from "@client/components/ui/navigation";
import type { PostingLibraryChoice, visibleResource } from "@server/services/nicejobs/posting-resources";

type MaterialAccess = { jobApplication: string } | { jobVersion: string; role: string };

export function jobMaterialFileHref(base: string, id: string, access: MaterialAccess) {
  const root = base === "/app/nicejobs" ? "/api/nicejobs" : base.replace(/\/gateway$/, "");
  return root + "/content/" + encodeURIComponent(id) + "?" + new URLSearchParams(access);
}

export function PostingMaterials({ title, resources, base, access, library = [] }: {
  title: string; resources: ReturnType<typeof visibleResource>[]; base: string;
  access: MaterialAccess; library?: PostingLibraryChoice[];
}) {
  if (!resources.length) return null;
  return <section><h3>{title} resources</h3><ul>{resources.map(item => {
    let href: string | undefined;
    let label = item.title;
    if (item.kind === "library") {
      if ("jobApplication" in access) {
        href = base + "?" + new URLSearchParams({ view: "training-resources", application: access.jobApplication, material: item.id });
      } else {
        const source = library.find(row => row.contentId === item.contentId);
        if (source) {
          label = source.title;
          href = base + "?" + new URLSearchParams({ view: "content-management", kind: "RESOURCE", versionId: source.id });
        }
      }
    } else href = item.kind === "file" ? jobMaterialFileHref(base, item.id, access) : item.url;
    return <li key={item.id}>{href ? <Anchor href={href} target={item.kind === "link" ? "_blank" : undefined}>{label}</Anchor> : label}
      <small> · {item.category}{item.kind !== "library" && (item.kind === "file" ? " · File" : " · Link")}{!href && " · Unavailable"}</small></li>;
  })}</ul></section>;
}
