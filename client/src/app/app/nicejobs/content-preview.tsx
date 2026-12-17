"use client";
import { Anchor } from "@client/components/ui/navigation";
import { ResourceMedia } from "./resource-media";
import type { LearningRecord } from "./lesson-checkpoint";
import { Disclosure } from "@client/components/ui/disclosure";
import { useEffect, useState } from "react";
export function ContentPreview({ realm, base, versionId, management, filename, mime, captions, transcript, applicationReference, learningRecord }: { realm: string; base: string; versionId: string; management: boolean; filename: string; mime: string; captions: string; transcript: string; applicationReference?: string; learningRecord?: LearningRecord }) {
  const root = realm === "jobs" ? base.replace(/\/gateway$/, "") + "/content" : "/api/nicejobs/content";
  const url = `${root}/${encodeURIComponent(versionId)}?management=${management}${applicationReference ? "&applicationReference=" + encodeURIComponent(applicationReference) : ""}`, preview = url + "&preview=true";
  const [captionUrl,setCaptionUrl] = useState<string>();
  useEffect(() => { if (!captions.startsWith("WEBVTT")) return; const object = URL.createObjectURL(new Blob([captions],{type:"text/vtt"})); setCaptionUrl(object); return () => URL.revokeObjectURL(object); },[captions]);
  return <section className="nj-content-preview"><h2>{management ? "File preview" : "Resource file"}</h2>
    <ResourceMedia key={versionId} src={preview} type={mime} title={mime.startsWith("image/") ? captions || filename : filename} record={learningRecord}>
      {captionUrl && <track kind="captions" src={captionUrl} srcLang="en" label="Captions" default/>}
    </ResourceMedia>
    <Anchor className="button" href={url}>Download {filename}</Anchor>{captions && <p className="nj-content-text">{captions}</p>}{transcript && <Disclosure title="Transcript"><p className="nj-content-text">{transcript}</p></Disclosure>}

  </section>;
}
