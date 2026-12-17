"use client";

import { useState, type ReactNode } from "react";
import { Feedback } from "@client/components/ui/feedback";
import { Button } from "@client/components/ui/primitives";
import styles from "./demo-level.module.css";
import media from "./resource-media.module.css";

export function RecordedLesson({ src, captions, title, completion }: {
  src: string; captions: string; title: string; completion?: ReactNode;
}) {
  const [watched, setWatched] = useState(false);
  const [transcript, setTranscript] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  async function readTranscript() {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(captions, { credentials: "same-origin" });
      if (!res.ok) throw new Error();
      // These local clips have one plain-text paragraph per timed WebVTT cue.
      const cues = (await res.text()).trim().split(/\r?\n\s*\r?\n/).slice(1)
        .map(block => block.split(/\r?\n/).slice(1).join(" ").trim()).filter(Boolean);
      if (!cues.length) throw new Error();
      setTranscript(cues);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  return <div className={styles.reading}>
    <video className={media.video} controls playsInline preload="metadata" aria-label={title} onEnded={() => setWatched(true)}>
      <source src={src} type="video/mp4"/><track kind="captions" srcLang="en" label="English" src={captions} default/>
    </video>
    {transcript.length > 0 ? <section aria-label="English transcript"><h3>English transcript</h3>
      {transcript.map(paragraph => <p key={paragraph}>{paragraph}</p>)}</section> :
      <Button size="sm" variant="flat" className="w-fit" isLoading={loading} onPress={readTranscript}>Read the English transcript</Button>}
    {error && <Feedback>The transcript could not be opened. Try again or use the video’s captions.</Feedback>}
    {completion && (watched || transcript.length > 0 ? completion : <p>Watch the walkthrough or read the transcript to complete this task.</p>)}
  </div>;
}
