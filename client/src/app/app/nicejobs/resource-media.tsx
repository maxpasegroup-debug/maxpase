"use client";

import { useRef, useState, type ReactNode } from "react";
import { Expand, X } from "lucide-react";
import { PrivateImage } from "@client/components/ui/media";
import { Button } from "@client/components/ui/primitives";
import { LessonMedia, type LearningRecord } from "./lesson-checkpoint";
import styles from "./resource-media.module.css";

function mediaKind(src: string, type?: string | null) {
  const kind = type?.split("/")[0].toUpperCase();
  if (kind === "AUDIO" || kind === "VIDEO" || kind === "IMAGE") return kind;
  if (!src.startsWith("https://")) return null;
  let path: string;
  try { path = new URL(src).pathname; } catch { return null; }
  if (/\.(mp3|m4a|aac|oga|ogg|wav|flac|opus)$/i.test(path)) return "AUDIO";
  if (/\.(mp4|m4v|webm|mov|ogv)$/i.test(path)) return "VIDEO";
  if (/\.(jpe?g|png|webp|gif|avif)$/i.test(path)) return "IMAGE";
  return null;
}

function ResourceImage({ src, title }: { src: string; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  if (failed) return <p role="status">Image preview unavailable.</p>;
  return <div className={styles.imageViewer}>
    <Button type="button" variant="light" disableRipple className={styles.thumbnail} aria-label={"Enlarge image: " + title} aria-haspopup="dialog"
      onPress={() => { dialog.current?.showModal(); setOpen(true); }}>
      <PrivateImage src={src} alt={title} width={320} height={200} onError={() => setFailed(true)}/>
      <span aria-hidden="true"><Expand size={16}/></span>
    </Button>
    <dialog ref={dialog} className={styles.dialog} aria-label={title} onClose={() => setOpen(false)}>
      <header><strong>{title}</strong><Button type="button" isIconOnly variant="light" aria-label="Close image viewer" onPress={() => dialog.current?.close()}><X size={20}/></Button></header>
      {open && <PrivateImage src={src} alt={title} width={960} height={640}/>}
    </dialog>
  </div>;
}

export function ResourceMedia({ src, type, title, record, children }: {
  src: string; type?: string | null; title: string; record?: LearningRecord; children?: ReactNode;
}) {
  const kind = mediaKind(src, type);
  if (!kind) return null;
  return kind === "IMAGE" ? <ResourceImage key={src} src={src} title={title}/> :
    <LessonMedia key={src} src={src} video={kind === "VIDEO"} label={title} record={record}>{children}</LessonMedia>;
}
