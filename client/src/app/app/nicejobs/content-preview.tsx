"use client";
import { Anchor } from "@client/components/ui/navigation";
import { PrivateImage } from "@client/components/ui/media";
import { LessonMedia, type LearningRecord } from "./lesson-checkpoint";
import { Disclosure } from "@client/components/ui/disclosure";
import { useEffect, useState } from "react";
export function ContentPreview({ realm, base, versionId, management, filename, mime, captions, transcript, applicationReference, learningRecord }: { realm: string; base: string; versionId: string; management: boolean; filename: string; mime: string; captions: string; transcript: string; applicationReference?: string; learningRecord?: LearningRecord }) {
  const root = realm === "jobs" ? base.startsWith("/sites/jobs") ? "/sites/jobs/content" : "/content" : "/api/nicejobs/content";
  const url = `${root}/${encodeURIComponent(versionId)}?management=${management}${applicationReference ? "&applicationReference=" + encodeURIComponent(applicationReference) : ""}`, preview = url + "&preview=true";
  const [captionUrl,setCaptionUrl] = useState<string>();
  useEffect(() => { if (!captions.startsWith("WEBVTT")) return; const object = URL.createObjectURL(new Blob([captions],{type:"text/vtt"})); setCaptionUrl(object); return () => URL.revokeObjectURL(object); },[captions]);
  return <section className="nj-content-preview"><h2>{management ? "File preview" : "Resource file"}</h2>
    {mime.startsWith("video/") || mime.startsWith("audio/") ? <LessonMedia key={versionId} src={preview} label={filename} video={mime.startsWith("video/")} record={learningRecord}>
      {captions.startsWith("WEBVTT") && <track kind="captions" src={captionUrl} srcLang="en" label="Captions" default/>}</LessonMedia> : mime.startsWith("image/") ? <PrivateImage src={preview} alt={captions || filename} width={960} height={640} /> : <p>PDF preview is available by downloading the private file.</p>}
    <Anchor className="button" href={url}>Download {filename}</Anchor>{captions && <p className="nj-content-text">{captions}</p>}{transcript && <Disclosure title="Transcript"><p className="nj-content-text">{transcript}</p></Disclosure>}

  </section>;
}
