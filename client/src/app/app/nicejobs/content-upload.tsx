"use client";
import { Feedback } from "@client/components/ui/feedback";
import { CONTENT_UPLOAD_HINT, CONTENT_UPLOAD_TIMEOUT_MS, MAX_CONTENT_BYTES, MAX_CONTENT_MB } from "@server/services/nicejobs/content-limits";
import { useCsrf } from "@client/components/ui/csrf";
import { NativeFileInput, TextField } from "@client/components/ui/form-fields";
import { Progress, Button } from "@client/components/ui/primitives";
import { ResponseSkeleton } from "@client/components/ui/loading-skeleton";
import { useEffect, useRef, useState } from "react";
import { CloudUpload, Upload, RotateCcw, X } from "lucide-react";
import styles from "./content-upload.module.css";

type Uploaded = { id: string; filename: string; mime: string; mediaType: string; bytes: number };
export function useContentUpload(realm: string, base: string, onBusy?: (busy: boolean) => void) {
  const csrf = useCsrf();
  const xhr = useRef<XMLHttpRequest | null>(null);
  const key = useRef("");
  const staged = useRef(new WeakMap<File, { key: string; id?: string }>());
  const [status, setStatus] = useState("IDLE");
  const [label, setLabel] = useState("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => () => { xhr.current?.abort(); }, []);
  const busy = status === "UPLOADING" || status === "VALIDATING";
  function reset(message = "") {
    key.current = "";
    setStatus("IDLE");
    setError(message);
  }
  function post<T extends { id: string }>(body: File | string, headers: Record<string, string>, uploadKey: string, title: string) {
    return new Promise<T>((resolve, reject) => {
      const request = new XMLHttpRequest();
      xhr.current = request;
      const url = realm === "jobs" ? base.replace(/\/gateway$/, "") + "/content/upload" : "/api/nicejobs/content/upload";
      request.open("POST", url);
      request.timeout = CONTENT_UPLOAD_TIMEOUT_MS + 30000;
      request.setRequestHeader("x-csrf-token", csrf);
      request.setRequestHeader("x-upload-key", uploadKey);
      for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
      setLabel(title);
      setProgress(0);
      setStatus(typeof body === "string" ? "VALIDATING" : "UPLOADING");
      request.upload.onprogress = event => {
        if (!event.lengthComputable || typeof body === "string") return;
        setProgress(Math.round(event.loaded / event.total * 100));
        if (event.loaded === event.total) setStatus("VALIDATING");
      };
      request.onload = () => {
        let result;
        try { result = JSON.parse(request.responseText); }
        catch { reject(new Error("Upload did not finish. Try again.")); return; }
        if (request.status < 200 || request.status >= 300 || !result?.id) {
          if (result?.expired) staged.current = new WeakMap();
          reject(new Error(result?.error || "Upload failed. Try again."));
          return;
        }
        resolve(result);
      };
      request.onerror = () => reject(new Error("Connection lost. Retry the same upload."));
      request.ontimeout = () => reject(new Error("Upload timed out. Retry to check its result."));
      request.onabort = () => reject(new Error("Upload cancelled. You can retry."));
      request.send(body);
    });
  }
  async function run<T>(transfer: (uploadKey: string) => Promise<T>, onUpload: (result: T) => void) {
    if (busy || xhr.current) return;
    if (!key.current) key.current = crypto.randomUUID();
    setError("");
    onBusy?.(true);
    try {
      const result = await transfer(key.current);
      setStatus("SUCCEEDED");
      onUpload(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Upload failed. Try again.");
      setStatus("FAILED");
    } finally {
      xhr.current = null;
      onBusy?.(false);
    }
  }
  function send(file: File, headers: Record<string, string>, onUpload: (result: Uploaded) => void) {
    return run(uploadKey => post<Uploaded>(file, headers, uploadKey, "Uploading"), onUpload);
  }
  function sendPractice(files: File[], response: string, target: Record<string, string>, onUpload: () => void) {
    return run(async uploadKey => {
      const fileIds: string[] = [];
      for (const [i, file] of files.entries()) {
        const item = staged.current.get(file) ?? { key: crypto.randomUUID() };
        staged.current.set(file, item);
        if (!item.id) {
          const result = await post(file, { ...target, "x-practice-upload": "file", "x-file-name": encodeURIComponent(file.name),
            "Content-Type": file.type || "application/octet-stream" }, item.key, `Uploading file ${i + 1} of ${files.length}`);
          item.id = result.id;
        }
        fileIds.push(item.id);
      }
      return post(JSON.stringify({ response, fileIds }), { ...target, "x-practice-upload": "submit",
        "Content-Type": "application/json" }, uploadKey, "Submitting response...");
    }, onUpload);
  }
  const feedback = <>
    {busy && <>{status === "VALIDATING" ? <ResponseSkeleton label={label.startsWith("Uploading") ? "Validating upload..." : label} /> :
      <Progress maxValue={100} value={progress} label={label} showValueLabel />}
      <Button type="button" title="Cancel upload" onClick={() => xhr.current?.abort()}><X size={16} aria-hidden="true" />Cancel</Button></>}
    {error && <Feedback tone="danger">{error}</Feedback>}
  </>;
  return { send, sendPractice, status, busy, reset, feedback };
}

export function ContentUpload({ realm, base, organizationId, onUpload, onBusy, onSelected, accept = ".mp4,.webm,.mp3,.wav,.m4a,.pdf,.png,.jpg,.jpeg,.webp", postingRoleId, dropzone = false, label = "Video, audio, PDF or image", legend = "Upload private file", successMessage = "File uploaded. Save the resource draft to attach it." }: { realm: string; base: string; organizationId?: string; onUpload: (file: Uploaded) => void; onBusy?: (busy: boolean) => void; postingRoleId?: string; onSelected?: (file: File | null) => void; accept?: string; dropzone?: boolean; label?: string; legend?: string; successMessage?: string }) {
  const { send, status, busy, reset, feedback } = useContentUpload(realm, base, onBusy);
  const [file, setFile] = useState<File | null>(null);
  const ready = Boolean(organizationId);
  function upload() {
    if (!file || !organizationId) return;
    const headers: Record<string, string> = { "x-organization-id": organizationId,
      "Content-Type": file.type || "application/octet-stream", "x-file-name": encodeURIComponent(file.name) };
    if (postingRoleId) headers["x-posting-role"] = postingRoleId;
    send(file, headers, onUpload);
  }
  function selectFile(selected: File | null) {
    const tooLarge = selected !== null && selected.size > MAX_CONTENT_BYTES;
    const accepted = tooLarge ? null : selected;
    setFile(accepted);
    onSelected?.(accepted);
    reset(tooLarge ? `This file is too large. ${CONTENT_UPLOAD_HINT}` : "");
  }
  return <fieldset className={dropzone ? styles.upload : "nj-content-upload"}><legend className={dropzone ? "sr-only" : undefined}>{legend}</legend>
    {dropzone ? <label className={styles.picker}>
      <NativeFileInput aria-label={legend} accept={accept} disabled={busy || !ready} onChange={event => {
        selectFile(event.target.files?.[0] ?? null);
      }}/>
      <CloudUpload size={25} aria-hidden="true"/>
      <strong>{file?.name ?? "Choose a file or drop it here"}</strong>
      <span>{label} · Up to {MAX_CONTENT_MB} MB</span>
    </label> : <TextField type="file" description={organizationId ? CONTENT_UPLOAD_HINT : `${CONTENT_UPLOAD_HINT} Select a company or division to upload.`} accept={accept} isDisabled={busy || !ready} onChange={event => selectFile(event.target.files?.[0] ?? null)} label={label} />}
    {feedback}
    {!busy && status !== "SUCCEEDED" && (!dropzone || file) && <Button color="primary" className="button" type="button" isDisabled={!file || !ready} onClick={upload}>{status === "FAILED" ? <RotateCcw size={16} aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}{status === "FAILED" ? "Retry upload" : "Upload file"}</Button>}
    {status === "SUCCEEDED" && <Feedback tone="success" toast>{successMessage}</Feedback>}
  </fieldset>;
}
