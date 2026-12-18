"use client";

import { useEffect, useId, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Eye, FileAudio, FileImage, FileSpreadsheet, FileText, FileVideo,
  LoaderCircle, Minus, Plus, Presentation, RotateCw, X } from "lucide-react";
import { PrivateImage } from "@client/components/ui/media";
import { Anchor } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { ResourceMedia } from "./resource-media";
import styles from "./practice-review-files.module.css";

type Attachment = { href: string; filename: string; mime: string };
const mediaIcons = { audio: FileAudio, video: FileVideo, image: FileImage };

function DocumentPage({ file, page, zoom, onLoad, setBusy }: {
  file: Attachment; page: number; zoom: number; onLoad: (pages: number) => void; setBusy: (busy: boolean) => void;
}) {
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let source: string | undefined;
    async function load() {
      const response = await fetch(file.href + "&previewPage=" + page, {
        signal: controller.signal, cache: "no-store", mode: "same-origin",
      });
      const pages = Number(response.headers.get("X-Preview-Pages"));
      if (!response.ok || response.headers.get("Content-Type") !== "image/png" || !Number.isSafeInteger(pages) || pages < page) {
        if (response.status === 429) return setError("The preview is busy. Try again in a moment.");
        if (response.status === 403 || response.status === 401) return setError("Check your access to this review and try again.");
        throw new Error();
      }
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      source = URL.createObjectURL(blob);
      setImage(source);
      onLoad(pages);
    }
    load().catch(() => {
      if (!controller.signal.aborted) setError("Preview unavailable. Try again or download the original file.");
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => {
      controller.abort();
      if (source) URL.revokeObjectURL(source);
    };
  }, [file.href, page, retry, onLoad, setBusy]);

  if (error) return <div className={styles.notice} role="status">{error}
    <Button type="button" variant="light" onPress={() => { setBusy(true); setImage(""); setError(""); setRetry(value => value + 1); }}>
      <RotateCw size={16} aria-hidden="true"/>Retry preview
    </Button>
  </div>;
  if (!image) return <div className={styles.notice} role="status"><LoaderCircle size={22} aria-hidden="true"/>Preparing page {page}…</div>;
  return <div className={styles.page} tabIndex={0} role="region" aria-label={"Page " + page + " of " + file.filename}>
    <PrivateImage src={image} width={1920} height={1920} style={{ width: zoom + "%", height: "auto" }}
      alt={file.filename + ", page " + page} onError={() => setError("Couldn’t display this page. Try again or download the original file.")}/>
  </div>;
}

function DocumentViewer({ file }: { file: Attachment }) {
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [busy, setBusy] = useState(true);
  function goTo(next: number) {
    setBusy(true);
    setPage(next);
  }
  return <>
    <div className={styles.toolbar}>
      <div>
        <Button isIconOnly variant="light" type="button" aria-label="Previous page" isDisabled={busy || page === 1}
          onPress={() => goTo(page - 1)}><ChevronLeft size={18}/></Button>
        <span aria-live="polite">Page {page}{pages > 0 && " of " + pages}</span>
        <Button isIconOnly variant="light" type="button" aria-label="Next page" isDisabled={busy || page >= pages}
          onPress={() => goTo(page + 1)}><ChevronRight size={18}/></Button>
      </div>
      <div>
        <Button isIconOnly variant="light" type="button" aria-label="Zoom out" isDisabled={zoom === 50}
          onPress={() => setZoom(zoom - 25)}><Minus size={16}/></Button>
        <Button variant="light" type="button" aria-label="Fit page to width" title="Fit to width"
          onPress={() => setZoom(100)}>{zoom}%</Button>
        <Button isIconOnly variant="light" type="button" aria-label="Zoom in" isDisabled={zoom === 300}
          onPress={() => setZoom(zoom + 25)}><Plus size={16}/></Button>
      </div>
    </div>
    <DocumentPage key={page} file={file} page={page} zoom={zoom} onLoad={setPages} setBusy={setBusy}/>
  </>;
}

export function PracticeReviewFiles({ files }: { files: Attachment[] }) {
  const [active, setActive] = useState("");
  const id = useId();
  return <ol className={styles.files} aria-label="Submitted files">
    {files.map((file, i) => {
      const { filename, mime, href } = file;
      const extension = filename.split(".").at(-1)?.toUpperCase();
      const media = mime.split("/")[0];
      const mediaIcon = media === "audio" || media === "image" || media === "video" ? mediaIcons[media] : null;
      const Icon = mediaIcon ?? (extension?.startsWith("XLS") ? FileSpreadsheet : extension?.startsWith("PPT") ? Presentation : FileText);
      const open = active === href;
      const panel = id + "-preview-" + i;
      return <li key={href} data-open={open}>
        <div className={styles.row}>
          <span className={styles.icon}><Icon size={20} aria-hidden="true"/></span>
          <div className={styles.name}>
            <strong>{filename}</strong>
            <small>File {i + 1} of {files.length} · {extension}</small>
          </div>
          <div className={styles.actions}>
            <Button type="button" variant="light" aria-controls={panel} aria-expanded={open}
              aria-label={(open ? "Close preview of " : "Preview ") + filename}
              onPress={() => setActive(open ? "" : href)}>
              {open ? <X size={16} aria-hidden="true"/> : <Eye size={16} aria-hidden="true"/>}{open ? "Close" : "Preview"}
            </Button>
            <Anchor href={href} aria-label={"Download " + filename} title="Download original">
              <Download size={16} aria-hidden="true"/>Download
            </Anchor>
          </div>
        </div>
        <div id={panel} hidden={!open} className={styles.viewer}>
          {open && (mediaIcon
            ? <ResourceMedia title={filename} type={mime} src={href + "&preview=true"}/>
            : <DocumentViewer file={file}/>)}
        </div>
      </li>;
    })}
  </ol>;
}
