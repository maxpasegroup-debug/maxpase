"use client";
import { Languages, PlaySquare } from "lucide-react";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import layout from "./enrollments.module.css";
import styles from "./admin-management.module.css";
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

type IntroType = "AUDIO" | "VIDEO";

function defaultType(item?: Introduction): IntroType {
  if (item?.publishedMediaType === "VIDEO" || item?.publishedMediaType === "AUDIO") return item.publishedMediaType;
  return item?.draftVideoFileId ? "VIDEO" : "AUDIO";
}

function savedDuration(item: Introduction | undefined, type: IntroType) {
  const draft = type === "AUDIO" ? item?.draftAudioDurationSeconds : item?.draftVideoDurationSeconds;
  return draft ?? (item?.publishedMediaType === type ? item.publishedDurationSeconds : null) ?? 0;
}

export function IntroVideoSettings({ items, organizationId, base, realm }: { items: Introduction[]; organizationId: string; base: string; realm: string }) {
  const [state, action, pending] = useActionState(manageNiceJobsIntroMedia, {} as IntroMediaState);
  const router = useRouter();
  const admin = realm === "jobs";
  const [language, setLanguage] = useState(items[0]?.languageCode);
  const current = items.find(item => item.languageCode === language) ?? items[0];
  const selected = current?.languageCode ?? "";
  const [mediaChoice, setMediaChoice] = useState<{ language: string; type: IntroType }>();
  const type = mediaChoice?.language === selected ? mediaChoice.type : defaultType(current);
  const [title, setTitle] = useState(current?.title ?? "Introduction to NICEJOBS");
  const [duration, setDuration] = useState(() => savedDuration(current, type));
  const [mediaId, setMediaId] = useState(""), [thumbnailId, setThumbnailId] = useState("");
  const [mediaFile, setMediaFile] = useState<File | null>(null), [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false), [thumbnailBusy, setThumbnailBusy] = useState(false);
  const busy = mediaBusy || thumbnailBusy;
  const mediaPreview = useMemo(() => mediaFile ? URL.createObjectURL(mediaFile) : null, [mediaFile]);
  const thumbPreview = useMemo(() => thumbnailFile ? URL.createObjectURL(thumbnailFile) : null, [thumbnailFile]);
  useEffect(() => { if (state.message) router.refresh(); }, [state, router]);
  useEffect(() => () => { if (mediaPreview) URL.revokeObjectURL(mediaPreview); }, [mediaPreview]);
  useEffect(() => () => { if (thumbPreview) URL.revokeObjectURL(thumbPreview); }, [thumbPreview]);
  useEffect(() => { if (current) setTitle(current.title); }, [current]);
  useEffect(() => {
    setDuration(savedDuration(current, type));
    setMediaId("");
    setThumbnailId("");
    setMediaFile(null);
    setThumbnailFile(null);
  }, [current, type]);
  const selectedDraftMedia = type === "AUDIO" ? current?.draftAudioFileId : current?.draftVideoFileId;
  const selectedDraftThumbnail = type === "AUDIO" ? current?.draftAudioThumbnailFileId : current?.draftVideoThumbnailFileId;
  const draftAsset = type === "AUDIO" ? "audio" : "video", draftThumbAsset = type === "AUDIO" ? "audio-thumbnail" : "video-thumbnail";
  const editor = useViewMotion<HTMLFormElement>(selected + "/" + type);
  const portalRoot = base.startsWith("/sites/jobs") ? "/sites/jobs" : "";
  const publicMedia = (asset: string) => realm === "jobs" ? `${portalRoot}/intro-media/${encodeURIComponent(selected)}/${asset}` : `/api/nicejobs/intro-media/public/${encodeURIComponent(selected)}/${asset}`;
  const draftMedia = (asset: string) => realm === "jobs" ? `${base.replace(/\/gateway$/, "")}/intro-media-draft/${encodeURIComponent(selected)}/${asset}` : `/api/nicejobs/intro-media/${encodeURIComponent(selected)}/${asset}`;
  const mediaUrl = mediaPreview ?? (selectedDraftMedia ? draftMedia(draftAsset) : current?.publishedMediaType === type && current.publishedMediaFileId ? publicMedia("media") : "");
  const thumbnailUrl = thumbPreview ?? (selectedDraftThumbnail ? draftMedia(draftThumbAsset) : current?.publishedMediaType === type && current.publishedThumbnailFileId ? publicMedia("thumbnail") : "");
  const addLanguage = <Form action={action} className={admin ? styles.languageForm : "nj-form"}><HiddenField name="realm" value={realm}/><HiddenField name="operation" value="add-language"/>{!admin && <h2>Add a language</h2>}<TextField name="languageName" placeholder="Tamil" minLength={2} maxLength={60} isRequired label="Language name" /><TextField name="languageCode" placeholder="ta" pattern="[a-z]{2,3}(-[a-z0-9]{2,8})*" maxLength={12} isRequired label="Language code" /><Button type="submit" color="primary" className="button" isDisabled={pending}><FormPendingLabel>Add language</FormPendingLabel></Button></Form>;
  const publishing = current && (
    <div className={admin ? styles.publishActions : "nj-intro-actions"}>
          {current.publishedAt && <ConfirmationForm action={action} confirmLabel="Unpublish" prompt={realm === "jobs" ? `Unpublish the ${current.languageName} introduction? Participants will lose access to the published version.` : undefined}>
            <HiddenField name="realm" value={realm}/><HiddenField name="operation" value="unpublish"/><HiddenField name="languageCode" value={selected}/>
            <Button type="submit" className="button secondary" isDisabled={pending}><FormPendingLabel>Unpublish</FormPendingLabel></Button>
          </ConfirmationForm>}
          {selectedDraftMedia && <ConfirmationForm action={action} confirmLabel="Replace introduction" prompt={realm === "jobs" && current.publishedAt ? `Replace the published ${current.languageName} introduction with this ${type.toLowerCase()} draft?` : undefined}>
            <HiddenField name="realm" value={realm}/><HiddenField name="operation" value="publish"/><HiddenField name="languageCode" value={selected}/><HiddenField name="mediaType" value={type}/>
            <Button type="submit" color="primary" className="button" isDisabled={pending}><FormPendingLabel>{admin ? "Publish saved" : "Publish selected"} {type.toLowerCase()}</FormPendingLabel></Button>
          </ConfirmationForm>}
        </div>
  );
  const draft = current && (
    <Form ref={editor} action={action} className={admin ? styles.mediaEditor : "nj-form"} aria-busy={pending}><h2>Prepare {current.languageName} introduction</h2><HiddenField name="realm" value={realm}/><HiddenField name="operation" value="save-draft"/><HiddenField name="languageCode" value={selected}/><HiddenField name="mediaType" value={type}/><HiddenField name="mediaFileId" value={mediaId}/><HiddenField name="thumbnailFileId" value={thumbnailId}/><HiddenField name="durationSeconds" value={duration}/>
          <TextField name="title" value={title} onChange={event => setTitle(event.target.value)} minLength={3} maxLength={100} isRequired label="Title" />
          <ChoiceField value={type} disabled={admin && (pending || busy)} label={admin ? "Media type" : "Active introduction type"} onValueChange={value => setMediaChoice({ language: selected, type: value as IntroType })}
      options={[{ value: "AUDIO", label: "Audio" }, { value: "VIDEO", label: "Video" }]} />
          <ContentUpload key={[selected, type, selectedDraftMedia].join("/")} realm={realm} base={base} organizationId={organizationId} accept={type === "AUDIO" ? ".mp3,.wav,.m4a" : ".mp4,.webm"} label={type === "AUDIO" ? "MP3, WAV or M4A audio" : "MP4 or WebM video"} legend="Introduction media" successMessage={admin ? "Media uploaded. Review it in Preview before saving." : "Media uploaded privately. Preview it below."} onBusy={setMediaBusy} onSelected={file => { setMediaFile(file); setMediaId(""); setDuration(0); }} onUpload={file => setMediaId(file.id)}/>
          <ContentUpload realm={realm} base={base} organizationId={organizationId} key={[selected, type, "thumbnail", selectedDraftThumbnail].join("/")} accept=".png,.jpg,.jpeg,.webp" label="PNG, JPEG or WebP image" legend="16:9 thumbnail" successMessage="Thumbnail uploaded privately." onBusy={setThumbnailBusy} onSelected={file => { setThumbnailFile(file); setThumbnailId(""); }} onUpload={file => setThumbnailId(file.id)}/>
          <p>{admin ? "Choose media between 3 seconds and 30 minutes." : "Use a short introduction (3–30 minutes)."} {duration > 0 && Number.isFinite(duration) && <>Duration · {duration} seconds.</>}</p><Button type="submit" color="primary" className="button" isDisabled={pending || busy || !mediaId || !thumbnailId || duration < 3 || !Number.isFinite(duration) || (admin && duration > 1800)}><FormPendingLabel>Save private draft</FormPendingLabel></Button>
        </Form>
  );
  const preview = current && <>
    <h2>Preview</h2>
      {admin ? <p>{mediaPreview ? "Selected file" : selectedDraftMedia ? "Saved draft" : mediaUrl ? "Published introduction" : "Choose a media file to preview this introduction."}</p> : <p>“Introduction to NICEJOBS” is shown to participants for audio introductions.</p>}{thumbnailUrl && (!admin || type === "AUDIO" || !mediaUrl) && <PrivateImage className="nj-intro-thumbnail" src={thumbnailUrl} alt={`${current.languageName} introduction thumbnail`} width={960} height={540}/>} {mediaUrl && (type === "VIDEO" ? <video poster={admin ? thumbnailUrl || undefined : undefined} className="nj-intro-preview" src={mediaUrl} controls playsInline preload="metadata" onLoadedMetadata={event => setDuration(Math.round(event.currentTarget.duration))}/> : <audio className="nj-intro-preview" src={mediaUrl} controls preload="metadata" onLoadedMetadata={event => setDuration(Math.round(event.currentTarget.duration))}/>)}
  </>;
  const feedback = <>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.message && <Feedback>{state.message}</Feedback>}</>;

  if (admin) return <section className={layout.page} aria-labelledby="intro-media-title">
    <header className={layout.heading}><h1 id="intro-media-title">Introduction media</h1>
      <p>Choose a language to preview its introduction or prepare a private draft.</p></header>
    <div className={styles.mediaWorkspace}>
      <div className={styles.languageColumn}>
        {items.length > 0 && <section className={layout.panel} aria-labelledby="intro-languages">
          <h2 id="intro-languages"><Languages size={18} aria-hidden="true"/> Languages</h2>
          <ul className={styles.languageList}>{items.map(item => <li key={item.id}>
            <Button type="button" variant="light" isDisabled={pending || busy} aria-pressed={item.languageCode === selected} onPress={() => setLanguage(item.languageCode)}>
              <strong>{item.languageName} <small>{item.languageCode}</small></strong>
              <span>{item.publishedAt ? ["Published", item.publishedMediaType?.toLowerCase()].filter(Boolean).join(" · ") : "Unpublished"}{(item.draftAudioFileId || item.draftVideoFileId) && " · Drafts: " + [item.draftAudioFileId && "audio", item.draftVideoFileId && "video"].filter(Boolean).join(", ")}</span>
            </Button>
          </li>)}</ul>
        </section>}
        <NativeDisclosure title="Add a language" defaultOpen={items.length === 0}>{addLanguage}</NativeDisclosure>
      </div>
      {current && <div className={styles.mediaColumn}>
        <section className={layout.panel + " " + styles.mediaPreview} aria-label={current.languageName + " introduction preview"}>
          {!mediaUrl && !thumbnailUrl && <PlaySquare size={22} aria-hidden="true"/>}{preview}{publishing}
        </section>
        {draft}
      </div>}
    </div>
    {feedback}
  </section>;

  return <section className="nj-workspace">
    <h1>Introduction Media Management</h1>
    <p>Prepare language-specific audio or video introductions. Draft uploads stay private. Publishing replaces the public version only after the complete draft is ready.</p>
    <div className="nj-intro-status-list"><h2>Language publication status</h2>{items.map(item => <div key={item.id}><strong>{item.languageName}</strong><code>{item.languageCode}</code><span>{item.publishedAt ? `Published · ${item.publishedMediaType}` : "Unpublished"}{item.draftAudioFileId || item.draftVideoFileId ? ` · Drafts: ${[item.draftAudioFileId && "audio", item.draftVideoFileId && "video"].filter(Boolean).join(", ")}` : ""}</span></div>)}</div>
    {addLanguage}
    {items.length ? <>
      <div className="nj-intro-select" ><ChoiceField value={selected} label="Language" onValueChange={selectedValue => setLanguage(selectedValue)}
      options={items.map(item => ({ value: item.languageCode, label: `${item.languageName} (${item.languageCode})` }))} /></div>
      {current && <>
        {publishing}{draft}{preview}
      </>}
    </> : <p>Add English and Malayalam to configure their introductions.</p>}
    {feedback}
  </section>;
}
