import { ResourceMedia } from "@client/app/app/nicejobs/resource-media";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Disclosure } from "@client/components/ui/disclosure";
import { Feedback } from "@client/components/ui/feedback";
import { ChevronLeft } from "lucide-react";
import { applicationService } from "@server/services/nicejobs/applications";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import layout from "@client/app/app/nicejobs/overview.module.css";
import styles from "@client/app/app/nicejobs/overview-opportunity.module.css";
import type { PostingLibraryChoice, visibleResource } from "@server/services/nicejobs/posting-resources";

type MaterialAccess = { jobApplication: string } | { jobVersion: string; role: string };
type MaterialsView = "training-resources" | "share-resources";
const formatLabels: Record<string, string> = { PDF: "PDF", IMAGE: "Image", VIDEO: "Video", AUDIO: "Audio" };

export function jobMaterialFileHref(base: string, id: string, access: MaterialAccess) {
  const root = base === "/app/nicejobs" ? "/api/nicejobs" : base.replace(/\/gateway$/, "");
  return root + "/content/" + encodeURIComponent(id) + "?" + new URLSearchParams(access);
}

export async function JobMaterialDetail({ userId, base, view, application, material }: {
  userId: string; base: string; view: MaterialsView; application: string; material: string;
}) {
  const { data } = await dashboardRead(() => applicationService.jobTrainingMaterial(userId, application, material));
  const file = data?.hasFile ? jobMaterialFileHref(base, material, {jobApplication: application}) : null;
  return <section className={layout.page}>
    <Link className={styles.back} href={base + "?view=" + view}><ChevronLeft size={16}/>{view === "share-resources" ? "Job materials" : "My Training"}</Link>
    {data ? <article className={layout.card}>
      <p>Job · {data.jobTitle}</p><h1>{data.title}</h1>{data.summary && <p>{data.summary}</p>}{data.purpose && <p>{data.purpose}</p>}
      {data.body && <p className="nj-content-text">{data.body}</p>}
      {data.steps.length > 0 && <ol>{data.steps.map((step, i) => <li key={i}><h3>{step.title}</h3><p>{step.instruction}</p>
        {step.checklist && <p>{step.checklist}</p>}{step.warning && <p>{step.warning}</p>}{step.escalation && <p>{step.escalation}</p>}</li>)}</ol>}
      {data.url && <ResourceMedia src={data.url} title={data.title}/>}
      {data.url && <Anchor href={data.url} target="_blank" rel="noopener noreferrer">Open resource</Anchor>}
      {file && <><ResourceMedia src={file + "&preview=true"} title={data.title} type={data.mediaType}/><Anchor href={file}>Download file</Anchor></>}
      {data.transcript && <Disclosure title="Transcript"><p className="nj-content-text">{data.transcript}</p></Disclosure>}
    </article> : <Feedback>This resource is unavailable.</Feedback>}
  </section>;
}

export function PostingMaterials({ title, resources, base, access, library = [], view }: {
  title: string; resources: ReturnType<typeof visibleResource>[]; base: string;
  access: MaterialAccess; library?: PostingLibraryChoice[]; view?: MaterialsView;
}) {
  if (!resources.length) return null;
  return <section><h3>{title} resources</h3><ul>{resources.map(item => {
    let href: string | undefined;
    let label = item.title;
    if (item.kind === "library") {
      if ("jobApplication" in access) {
        const destination = view ?? (item.category === "Training material" ? "training-resources" : "share-resources");
        href = base + "?" + new URLSearchParams({ view: destination, application: access.jobApplication, material: item.id });
      } else {
        const source = library.find(row => row.contentId === item.contentId);
        if (source) {
          label = source.title;
          href = base + "?" + new URLSearchParams({ view: "content-management", kind: "RESOURCE", versionId: source.id });
        }
      }
    } else href = item.kind === "file" ? jobMaterialFileHref(base, item.id, access) : item.url;
    const format = item.kind === "file" ? formatLabels[item.mediaType ?? ""] ?? "File" : item.kind === "link" ? "Link" : "Library resource";
    return <li key={item.id}>{href ? <Anchor href={href} target={item.kind === "link" ? "_blank" : undefined}>{label}</Anchor> : label}
      <small> · {item.category} · {format}{!href && " · Unavailable"}</small>
      {href && item.kind !== "library" && <ResourceMedia src={item.kind === "file" ? href + "&preview=true" : href}
        type={item.kind === "file" ? item.mediaType : undefined} title={label}/>}
    </li>;
  })}</ul></section>;
}
