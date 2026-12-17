"use client";

import { useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { useRouter } from "next/navigation";
import { useCsrf } from "@client/components/ui/csrf";
import { Button } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";
import { applicationAction } from "@server/view-actions/ssr-function";

import styles from "./resource-media.module.css";

export type LearningRecord = { realm: string; reference: string; activityId: string; second: number | null };

function useLearningCheckpoint(record?: LearningRecord) {
  const csrf = useCsrf(), [error,setError] = useState("");
  async function save(second?:number) {
    if (!record) return false;
    const fields = new FormData();
    fields.set("_csrf",csrf);
    fields.set("realm",record.realm);
    fields.set("operation","LEARNING_CHECKPOINT");
    fields.set("command",JSON.stringify({ reference:record.reference,activityId:record.activityId,second }));
    try {
      const response = await applicationAction({},fields);
      setError(response.error ?? "");
      return !!response.success;
    } catch { setError("Your learning position could not be saved."); return false; }
  }
  return {save,error};
}

export function StartLearning({ record }: { record: LearningRecord }) {
  const {save,error} = useLearningCheckpoint(record), [busy,setBusy] = useState(false), router = useRouter();
  return <><Button color="primary" isLoading={busy} onPress={async () => {setBusy(true); if(await save()) router.refresh(); setBusy(false);}}>Start lesson</Button>
    {error && <Feedback tone="danger">{error}</Feedback>}</>;
}

export function LessonMedia({ src, label, video, children, record }: { src:string;label:string;video:boolean;children?:ReactNode;record?:LearningRecord }) {
  const {save,error} = useLearningCheckpoint(record);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false), queued = useRef<number | null>(null), last = useRef(-1);
  async function persist(second:number) {
    if (!record || !Number.isFinite(second) || second < 0) return;
    queued.current = Math.floor(second);
    if (pending.current) return;
    pending.current = true;
    try {
      while (queued.current !== null) {
        const value = queued.current;
        queued.current = null;
        if (value !== last.current && await save(value)) last.current = value;
      }
    } finally { pending.current = false; }
  }
  function onLoadedMetadata(e:SyntheticEvent<HTMLMediaElement>) {
    const media = e.currentTarget;
    if (record?.second && record.second < media.duration - 1) media.currentTime = record.second;
    last.current = Math.floor(media.currentTime);
  }
  const props = {
    controls:true, preload:record ? "metadata" : "none", src, onError:() => setFailed(true), onLoadedData:() => setFailed(false), "aria-label":label, onLoadedMetadata,
    onTimeUpdate:(e:SyntheticEvent<HTMLMediaElement>) => {if (!e.currentTarget.paused && Math.abs(e.currentTarget.currentTime-last.current)>=15) void persist(e.currentTarget.currentTime);},
    onPause:(e:SyntheticEvent<HTMLMediaElement>) => { void persist(e.currentTarget.currentTime); },
    onEnded:(e:SyntheticEvent<HTMLMediaElement>) => { void persist(e.currentTarget.currentTime); }
  };
  return <>{video ? <video className={styles.video} {...props} playsInline>{children}</video> : <audio className={styles.audio} {...props}/>}
    {failed && <p role="status">Playback unavailable. Open the original resource to continue.</p>}
    {record && <small>Playback position is saved as you listen or watch.</small>}{error && <Feedback tone="warning">{error}</Feedback>}</>;
}
