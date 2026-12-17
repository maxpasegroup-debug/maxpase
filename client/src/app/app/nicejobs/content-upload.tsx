"use client";
import { Feedback } from "@client/components/ui/feedback";
import { CONTENT_UPLOAD_HINT, CONTENT_UPLOAD_TIMEOUT_MS, MAX_CONTENT_BYTES, MAX_CONTENT_MB } from "@server/services/nicejobs/content-limits";
import { useCsrf } from "@client/components/ui/csrf";
import { TextField } from "@client/components/ui/form-fields";
import { Progress, Button } from "@client/components/ui/primitives";
import { ResponseSkeleton } from "@client/components/ui/loading-skeleton";
import { useEffect, useRef, useState } from "react";
import { CloudUpload, Upload, RotateCcw, X } from "lucide-react";
import styles from "./content-upload.module.css";

type Uploaded = { id: string; filename: string; mime: string; mediaType: string; bytes: number };
export function ContentUpload({ realm, base, organizationId, onUpload, onBusy, onSelected, accept = ".mp4,.webm,.mp3,.wav,.m4a,.pdf,.png,.jpg,.jpeg,.webp", postingRoleId, dropzone = false, label = "Video, audio, PDF or image", legend = "Upload private file", successMessage = "File uploaded. Save the resource draft to attach it." }: { realm: string; base: string; organizationId: string; onUpload: (file: Uploaded) => void; onBusy?: (busy: boolean) => void; postingRoleId?: string; onSelected?: (file: File | null) => void; accept?: string; dropzone?: boolean; label?: string; legend?: string; successMessage?: string }) {
  const csrf = useCsrf();
  const xhr = useRef<XMLHttpRequest | null>(null), key = useRef<string>(""), [file, setFile] = useState<File | null>(null), [status, setStatus] = useState("IDLE"), [progress, setProgress] = useState(0), [error, setError] = useState("");
  useEffect(() => () => { xhr.current?.abort(); }, []);
  const busy = status === "UPLOADING" || status === "VALIDATING";
  function upload() {
    if (!file || !organizationId || busy) return;
    if (!key.current) key.current = crypto.randomUUID();
    const request = new XMLHttpRequest(); xhr.current = request;
    const url = realm === "jobs" ? base.replace(/\/gateway$/, "") + "/content/upload" : "/api/nicejobs/content/upload";
    request.open("POST", url); request.timeout = CONTENT_UPLOAD_TIMEOUT_MS + 30000;
    request.setRequestHeader("x-csrf-token", csrf);
    if (postingRoleId) request.setRequestHeader("x-posting-role", postingRoleId);
    request.setRequestHeader("Content-Type", file.type || "application/octet-stream"); request.setRequestHeader("x-file-name", encodeURIComponent(file.name)); request.setRequestHeader("x-organization-id", organizationId); request.setRequestHeader("x-upload-key", key.current);
    setError(""); setProgress(0); setStatus("UPLOADING"); onBusy?.(true);
    const fail = (message: string) => { setError(message); setStatus("FAILED"); onBusy?.(false); };
    request.upload.onprogress = event => { if (event.lengthComputable) { const p = Math.round(event.loaded / event.total * 100); setProgress(p); if (p === 100) setStatus("VALIDATING"); } };
    request.onload = () => { let result; try { result = JSON.parse(request.responseText); } catch { fail("Upload did not finish. Try again."); return; } if (request.status < 200 || request.status >= 300 || !result.id) { fail(result.error || "Upload failed. Try again."); return; } setStatus("SUCCEEDED"); onBusy?.(false); onUpload(result); };
    request.onerror = () => fail("Connection lost. Retry the same upload."); request.ontimeout = () => fail("Upload timed out. Retry to check its result."); request.onabort = () => fail("Upload cancelled. You can retry.");
    request.send(file);
  }
  function selectFile(selected: File | null) {
    const tooLarge = selected !== null && selected.size > MAX_CONTENT_BYTES;
    const accepted = tooLarge ? null : selected;
    setFile(accepted);
    onSelected?.(accepted);
    key.current = "";
    setStatus("IDLE");
    setProgress(0);
    setError(tooLarge ? `This file is too large. ${CONTENT_UPLOAD_HINT}` : "");
  }
  return <fieldset className={dropzone ? styles.upload : "nj-content-upload"}><legend className={dropzone ? "sr-only" : undefined}>{legend}</legend>
    {dropzone ? <label className={styles.picker}>
      <input type="file" aria-label={legend} accept={accept} disabled={busy || !organizationId} onChange={event => selectFile(event.target.files?.[0] ?? null)} />
      <CloudUpload size={25} aria-hidden="true"/>
      <strong>{file?.name ?? "Choose a file or drop it here"}</strong>
      <span>{label} · Up to {MAX_CONTENT_MB} MB</span>
    </label> : <TextField type="file" description={organizationId ? CONTENT_UPLOAD_HINT : `${CONTENT_UPLOAD_HINT} Select a company or division to upload.`} accept={accept} isDisabled={busy || !organizationId} onChange={event => selectFile(event.target.files?.[0] ?? null)} label={label} />}
    {busy && <>{status === "VALIDATING" ? <ResponseSkeleton label="Validating file..." /> : <><Progress maxValue={100} value={progress} label="Uploading file" showValueLabel /></>}<Button type="button" title="Cancel upload" onClick={() => xhr.current?.abort()}><X size={16} aria-hidden="true" />Cancel</Button></>}
    {!busy && status !== "SUCCEEDED" && (!dropzone || file) && <Button color="primary" className="button" type="button" isDisabled={!file || !organizationId} onClick={upload}>{status === "FAILED" ? <RotateCcw size={16} aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}{status === "FAILED" ? "Retry upload" : "Upload file"}</Button>}
    {error && <Feedback tone="danger">{error}</Feedback>}{status === "SUCCEEDED" && <Feedback tone="success" toast>{successMessage}</Feedback>}
  </fieldset>;
}
