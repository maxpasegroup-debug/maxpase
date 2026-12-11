import { Anchor } from "@client/components/ui/navigation";
import type { visibleResource } from "@server/services/nicejobs/posting-resources";

export function PostingMaterials({ title, resources, base, access }: {
  title: string; resources: ReturnType<typeof visibleResource>[]; base: string;
  access: { jobApplication: string } | { jobVersion: string; role: string };
}) {
  if (!resources.length) return null;
  const contentPath = (base === "/app/nicejobs" ? "/api/nicejobs" : base.replace(/\/gateway$/, "")) + "/content/";
  return <section><h3>{title} resources</h3><ul>{resources.map(item =>
    <li key={item.id}><Anchor href={item.kind === "link" ? item.url : contentPath + item.id + "?" + new URLSearchParams(access)}
      target={item.kind === "link" ? "_blank" : undefined}>{item.title}</Anchor>
      <small> · {item.category} · {item.kind === "file" ? "File" : "Link"}</small></li>)}</ul></section>;
}
