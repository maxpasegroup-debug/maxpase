import { ResourceShare } from "@client/app/app/nicejobs/resource-share";
import { ResourceMedia } from "@client/app/app/nicejobs/resource-media";
import { Anchor, Link } from "@client/components/ui/navigation";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { Disclosure } from "@client/components/ui/disclosure";
import { Feedback } from "@client/components/ui/feedback";
import { BookOpen, ChevronLeft, FileAudio, FileImage, FileText, FileVideo, Link2 } from "lucide-react";
import flow from "@client/app/app/nicejobs/level-workflow.module.css";
import { applicationService } from "@server/services/nicejobs/applications";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import layout from "@client/app/app/nicejobs/overview.module.css";
import styles from "@client/app/app/nicejobs/overview-opportunity.module.css";
import type { niceJobsService } from "@server/services/nicejobs/service";
import type { visibleResource } from "@server/services/nicejobs/posting-resources";

type MaterialAccess = { jobApplication: string } | { jobVersion: string; role: string } | { levelJob: string };
type MaterialsView = "training-resources" | "share-resources";
type MaterialOrigin = { lesson?: string; format?: string; materialSearch?: string };
const formatLabels: Record<string, string> = { PDF: "PDF", IMAGE: "Image", VIDEO: "Video", AUDIO: "Audio" };

export function jobMaterialFileHref(base: string, id: string, access: MaterialAccess) {
  const root = base === "/app/nicejobs" ? "/api/nicejobs" : base.replace(/\/gateway$/, "");
  return root + "/content/" + encodeURIComponent(id) + "?" + new URLSearchParams(access);
}

type PostingPreview = Awaited<ReturnType<typeof niceJobsService.postingPreviews>>[number];

function MaterialBody({ data, file }: { data: Omit<PostingPreview, "contentId">; file: string | null }) {
  return <>
    {data.summary && <p>{data.summary}</p>}{data.purpose && <p>{data.purpose}</p>}
    {data.body && <p className="nj-content-text">{data.body}</p>}
    {data.steps.length > 0 && <ol>{data.steps.map((step, i) => <li key={i}><h3>{step.title}</h3><p>{step.instruction}</p>
      {step.checklist && <p>{step.checklist}</p>}{step.warning && <p>{step.warning}</p>}{step.escalation && <p>{step.escalation}</p>}</li>)}</ol>}
    {data.url && <ResourceMedia src={data.url} title={data.title}/>}
    {data.url && <Anchor href={data.url} target="_blank" rel="noopener noreferrer">Open resource</Anchor>}
    {file && <><ResourceMedia src={file + "&preview=true"} title={data.title} type={data.mediaType}/><Anchor href={file}>Download file</Anchor></>}
    {data.transcript && <Disclosure title="Transcript"><p className="nj-content-text">{data.transcript}</p></Disclosure>}
  </>;
}

export async function JobMaterialDetail({ userId, base, view, application, material, job, origin }: {
  userId: string; base: string; view: MaterialsView; application: string | { jobKey: string }; material: string; job?: string;
  origin?: MaterialOrigin;
}) {
  const { data } = await dashboardRead(() => applicationService.jobTrainingMaterial(userId, application, material));
  const file = data?.hasFile ? jobMaterialFileHref(base, material, typeof application === "string"
    ? { jobApplication: application } : { levelJob: application.jobKey }) : null;
  const fromLevel = job && view === "training-resources";
  const back = fromLevel ? base + "?" + new URLSearchParams({view:"level-details", job, tool:"lessons", ...origin})
    + (origin?.lesson ? "#lesson-" + encodeURIComponent(origin.lesson) : "")
    : base + "?" + new URLSearchParams(job ? {view:"level-details", job, tool:view, ...origin} : {view});
  return <section className={layout.page}>
    <Link className={styles.back} href={back}><ChevronLeft size={16}/>{fromLevel ? "Job lessons" : job ? "Marketing Kit" : view === "share-resources" ? "Job materials" : "My Training"}</Link>
    {data ? <article className={layout.card}>
      <p>Job · {data.jobTitle}</p><h1>{data.title}</h1>
      <MaterialBody data={data} file={file}/>
    </article> : <Feedback>This resource is unavailable.</Feedback>}
  </section>;
}

export function PostingMaterials({ title, resources, base, access, library = [], view, job, origin }: {
  title: string; resources: ReturnType<typeof visibleResource>[]; base: string;
  origin?: MaterialOrigin;
  access: MaterialAccess; library?: PostingPreview[]; view?: MaterialsView; job?: string;
}) {
  if (!resources.length) return null;
  return <section><h3>{title} resources</h3><ul className={job ? flow.materials : undefined}>{resources.map(item => {
    let href: string | undefined;
    const label = item.title;
    if (item.kind === "library") {
      if ("levelJob" in access || job && view === "training-resources") {
        const key = "levelJob" in access ? access.levelJob : job!;
        href = base + "?" + new URLSearchParams({ view: "level-details", job: key, material: item.id, tool: view === "share-resources" ? view : "lessons", ...origin });
      } else if ("jobApplication" in access) {
        const destination = view ?? (item.category === "Training material" ? "training-resources" : "share-resources");
        href = base + "?" + new URLSearchParams({ view: destination, application: access.jobApplication, material: item.id, ...(job && {job,tool:destination}) });
      } else {
        const source = library.find(row => row.contentId === item.contentId);
        if (source) {
          return <li key={item.id}><NativeDisclosure title={source.title + " · " + item.category}>
            <MaterialBody data={source} file={source.hasFile ? jobMaterialFileHref(base, item.id, access) : null}/>
          </NativeDisclosure></li>;
        }
      }
    } else href = item.kind === "file" ? jobMaterialFileHref(base, item.id, access) : item.url;
    const format = item.kind === "file" ? formatLabels[item.mediaType ?? ""] ?? "File" : item.kind === "link" ? "Link" : "Library resource";
    const Icon = item.kind === "link" ? Link2 : item.kind === "library" ? BookOpen : item.mediaType === "IMAGE" ? FileImage
      : item.mediaType === "AUDIO" ? FileAudio : item.mediaType === "VIDEO" ? FileVideo : FileText;
    return <li key={item.id}>{job && <Icon aria-hidden size={20}/>} {href ? <Anchor href={href} target={item.kind === "link" ? "_blank" : undefined}>{label}</Anchor> : label}
      <small>{!job && " · "}{item.category} · {format}{!href && " · Unavailable"}</small>
      {href && item.kind !== "library" && <ResourceMedia src={item.kind === "file" ? href + "&preview=true" : href}
        type={item.kind === "file" ? item.mediaType : undefined} title={label}/>}
      {view === "share-resources" && job && item.kind === "link" && <ResourceShare label="Share link" material={{ title: label, text: label, url: item.url }}/>}
    </li>;
  })}</ul></section>;
}
