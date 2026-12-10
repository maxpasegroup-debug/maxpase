"use client";
import { PrivateImage } from "@client/components/ui/media";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { ConfirmationForm } from "@client/components/ui/confirmation-form";
import { Feedback } from "@client/components/ui/feedback";
import { TextField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { FormPendingLabel } from "@client/components/ui/pending-label";
import { useViewMotion } from "@client/components/ui/view-motion";
import { Button } from "@client/components/ui/primitives";
import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ContentUpload } from "./content-upload";
import { manageNiceJobsIntroMedia, type IntroMediaState } from "@server/view-actions/ssr-function";

type Introduction = { id: string; languageCode: string; languageName: string; title: string; draftAudioFileId: string | null; draftAudioThumbnailFileId: string | null; draftAudioDurationSeconds: number | null; draftVideoFileId: string | null; draftVideoThumbnailFileId: string | null; draftVideoDurationSeconds: number | null; publishedMediaType: string | null; publishedMediaFileId: string | null; publishedThumbnailFileId: string | null; publishedDurationSeconds: number | null; publishedAt: Date | null };

export function IntroVideoSettings({ items, organizationId, base, realm }: { items: Introduction[]; organizationId: string; base: string; realm: string }) {
  const [state, action, pending] = useActionState(manageNiceJobsIntroMedia, {} as IntroMediaState), router = useRouter();
  const [selected, setSelected] = useState(items[0]?.languageCode ?? "en"), [type, setType] = useState<"AUDIO" | "VIDEO">("AUDIO"), [mediaId, setMediaId] = useState(""), [thumbnailId, setThumbnailId] = useState(""), [mediaFile, setMediaFile] = useState<File | null>(null), [thumbnailFile, setThumbnailFile] = useState<File | null>(null), [duration, setDuration] = useState(0), [title, setTitle] = useState("Introduction to NICEJOBS"), [busy, setBusy] = useState(false);
  const current = items.find(item => item.languageCode === selected), mediaPreview = useMemo(() => mediaFile ? URL.createObjectURL(mediaFile) : null, [mediaFile]), thumbPreview = useMemo(() => thumbnailFile ? URL.createObjectURL(thumbnailFile) : null, [thumbnailFile]);
  useEffect(() => { if (state.message) router.refresh(); }, [state.message, router]);
  useEffect(() => () => { if (mediaPreview) URL.revokeObjectURL(mediaPreview); if (thumbPreview) URL.revokeObjectURL(thumbPreview); }, [mediaPreview, thumbPreview]);
  useEffect(() => { if (current) { const initialType = current.publishedMediaType === "AUDIO" || current.draftAudioFileId && !current.draftVideoFileId ? "AUDIO" : current.publishedMediaType === "VIDEO" || current.draftVideoFileId ? "VIDEO" : "AUDIO"; setTitle(current.title); setType(initialType); setDuration(initialType === "AUDIO" ? current.draftAudioDurationSeconds ?? (current.publishedMediaType === "AUDIO" ? current.publishedDurationSeconds : null) ?? 0 : current.draftVideoDurationSeconds ?? (current.publishedMediaType === "VIDEO" ? current.publishedDurationSeconds : null) ?? 0); setMediaId(""); setThumbnailId(""); setMediaFile(null); setThumbnailFile(null); } }, [selected, items]);
  const selectedDraftMedia = type === "AUDIO" ? current?.draftAudioFileId : current?.draftVideoFileId;
  const selectedDraftThumbnail = type === "AUDIO" ? current?.draftAudioThumbnailFileId : current?.draftVideoThumbnailFileId;
  const draftAsset = type === "AUDIO" ? "audio" : "video", draftThumbAsset = type === "AUDIO" ? "audio-thumbnail" : "video-thumbnail";
  const editor = useViewMotion<HTMLFormElement>(selected + "/" + type);
  const portalRoot = base.startsWith("/sites/jobs") ? "/sites/jobs" : "";
  const publicMedia = (asset: string) => realm === "jobs" ? `${portalRoot}/intro-media/${encodeURIComponent(selected)}/${asset}` : `/api/nicejobs/intro-media/public/${encodeURIComponent(selected)}/${asset}`;
  const draftMedia = (asset: string) => realm === "jobs" ? `${base.replace(/\/gateway$/, "")}/intro-media-draft/${encodeURIComponent(selected)}/${asset}` : `/api/nicejobs/intro-media/${encodeURIComponent(selected)}/${asset}`;
  const mediaUrl = mediaPreview ?? (selectedDraftMedia ? draftMedia(draftAsset) : current?.publishedMediaType === type && current.publishedMediaFileId ? publicMedia("media") : "");
  const thumbnailUrl = thumbPreview ?? (selectedDraftThumbnail ? draftMedia(draftThumbAsset) : current?.publishedMediaType === type && current.publishedThumbnailFileId ? publicMedia("thumbnail") : "");
  return <section className="nj-workspace">
    <h1>Introduction Media Management</h1>
    <p>Prepare language-specific audio or video introductions. Draft uploads stay private. Publishing replaces the public version only after the complete draft is ready.</p>
    <div className="nj-intro-status-list"><h2>Language publication status</h2>{items.map(item => <div key={item.id}><strong>{item.languageName}</strong><code>{item.languageCode}</code><span>{item.publishedAt ? `Published · ${item.publishedMediaType}` : "Unpublished"}{item.draftAudioFileId || item.draftVideoFileId ? ` · Drafts: ${[item.draftAudioFileId && "audio", item.draftVideoFileId && "video"].filter(Boolean).join(", ")}` : ""}</span></div>)}</div>
    <Form action={action} className="nj-form"><HiddenField name="realm" value={realm}/><HiddenField name="operation" value="add-language"/><h2>Add a language</h2><TextField name="languageName" placeholder="Tamil" minLength={2} maxLength={60} isRequired label="Language name" /><TextField name="languageCode" placeholder="ta" pattern="[a-z]{2,3}(-[a-z0-9]{2,8})*" maxLength={12} isRequired label="Language code" /><Button type="submit" color="primary" className="button" isDisabled={pending}><FormPendingLabel>Add language</FormPendingLabel></Button></Form>
    {items.length ? <>
      <div className="nj-intro-select" ><ChoiceField value={selected} label="Language" onValueChange={selectedValue => setSelected(selectedValue)}
      options={items.map(item => ({ value: item.languageCode, label: `${item.languageName} (${item.languageCode})` }))} /></div>
      {current && <>
        <div className="nj-intro-actions">
          {current.publishedAt && <ConfirmationForm action={action} confirmLabel="Unpublish" prompt={realm === "jobs" ? `Unpublish the ${current.languageName} introduction? Participants will lose access to the published version.` : undefined}>
            <HiddenField name="realm" value={realm}/><HiddenField name="operation" value="unpublish"/><HiddenField name="languageCode" value={selected}/>
            <Button type="submit" className="button secondary" isDisabled={pending}><FormPendingLabel>Unpublish</FormPendingLabel></Button>
          </ConfirmationForm>}
          {selectedDraftMedia && <ConfirmationForm action={action} confirmLabel="Replace introduction" prompt={realm === "jobs" && current.publishedAt ? `Replace the published ${current.languageName} introduction with this ${type.toLowerCase()} draft?` : undefined}>
            <HiddenField name="realm" value={realm}/><HiddenField name="operation" value="publish"/><HiddenField name="languageCode" value={selected}/><HiddenField name="mediaType" value={type}/>
            <Button type="submit" color="primary" className="button" isDisabled={pending}><FormPendingLabel>Publish selected {type.toLowerCase()}</FormPendingLabel></Button>
          </ConfirmationForm>}
        </div>
        <Form ref={editor} action={action} className="nj-form" aria-busy={pending}><h2>Prepare {current.languageName} introduction</h2><HiddenField name="realm" value={realm}/><HiddenField name="operation" value="save-draft"/><HiddenField name="languageCode" value={selected}/><HiddenField name="mediaType" value={type}/><HiddenField name="mediaFileId" value={mediaId}/><HiddenField name="thumbnailFileId" value={thumbnailId}/><HiddenField name="durationSeconds" value={duration}/>
          <TextField name="title" value={title} onChange={event => setTitle(event.target.value)} minLength={3} maxLength={100} isRequired label="Title" />
          <ChoiceField value={type} label="Active introduction type" onValueChange={selectedValue => { const next = selectedValue as "AUDIO" | "VIDEO"; setType(next); setMediaId(""); setMediaFile(null); setDuration(next === "AUDIO" ? current.draftAudioDurationSeconds ?? 0 : current.draftVideoDurationSeconds ?? 0); }}
      options={[{ value: "AUDIO", label: "Audio" }, { value: "VIDEO", label: "Video" }]} />
          <ContentUpload realm={realm} base={base} organizationId={organizationId} accept={type === "AUDIO" ? ".mp3,.wav,.m4a" : ".mp4,.webm"} label={type === "AUDIO" ? "MP3, WAV or M4A audio" : "MP4 or WebM video"} legend="Introduction media" successMessage="Media uploaded privately. Preview it below." onBusy={setBusy} onSelected={file => { setMediaFile(file); setMediaId(""); setDuration(0); }} onUpload={file => { setMediaId(file.id); const local = mediaPreview; if (local) { const probe = document.createElement(type === "AUDIO" ? "audio" : "video"); probe.src = local; probe.onloadedmetadata = () => setDuration(Math.max(3, Math.round(probe.duration))); } }}/>
          <ContentUpload realm={realm} base={base} organizationId={organizationId} accept=".png,.jpg,.jpeg,.webp" label="PNG, JPEG or WebP image" legend="16:9 thumbnail" successMessage="Thumbnail uploaded privately." onBusy={setBusy} onSelected={file => { setThumbnailFile(file); setThumbnailId(""); }} onUpload={file => setThumbnailId(file.id)}/>
          <p>Use a short introduction (3–30 minutes). Preview duration: {duration ? `${duration} seconds` : "upload and preview the media to read its duration"}.</p><Button type="submit" color="primary" className="button" isDisabled={pending || busy || !mediaId || !thumbnailId || duration < 3}><FormPendingLabel>Save private draft</FormPendingLabel></Button>
        </Form>
        <h2>Preview</h2><p>“Introduction to NICEJOBS” is shown to participants for audio introductions.</p>{thumbnailUrl && <PrivateImage className="nj-intro-thumbnail" src={thumbnailUrl} alt={`${current.languageName} introduction thumbnail`} width={960} height={540}/>} {mediaUrl && (type === "VIDEO" ? <video className="nj-intro-preview" src={mediaUrl} controls playsInline preload="metadata" onLoadedMetadata={event => setDuration(Math.round(event.currentTarget.duration))}/> : <audio className="nj-intro-preview" src={mediaUrl} controls preload="metadata" onLoadedMetadata={event => setDuration(Math.round(event.currentTarget.duration))}/>)}
      </>}
    </> : <p>Add English and Malayalam to configure their introductions.</p>}
    {state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.message && <Feedback>{state.message}</Feedback>}
  </section>;
}
