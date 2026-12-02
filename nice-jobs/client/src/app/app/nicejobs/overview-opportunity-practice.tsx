"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, FileText, MessagesSquare, Mic, RotateCcw, Volume2 } from "lucide-react";
import { Button } from "@client/components/ui/primitives";
import { Feedback } from "@client/components/ui/feedback";
import { Image } from "@client/components/ui/media";
import { TextAreaField } from "@client/components/ui/form-fields";
import styles from "./overview-opportunity.module.css";

type Mode = "voice" | "text" | "scripts";
export function OverviewPractice({ conversation, introduction, completion }: {
  conversation: readonly { question: string; guidance: string }[]; introduction?: string; completion?: ReactNode;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [round, setRound] = useState(0);
  const [responses, setResponses] = useState<string[]>([]);
  const [speechIssue, setSpeechIssue] = useState("");
  const prompt = conversation[round];
  useEffect(() => () => { window.speechSynthesis?.cancel(); }, []);

  function speak(text: string) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setSpeechIssue("Audio playback is unavailable in this browser. Read the learner’s question below and answer aloud.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-IN";
    utterance.onerror = event => {
      if (event.error !== "interrupted" && event.error !== "canceled") setSpeechIssue("The learner’s audio could not play. You can read the question and continue aloud.");
    };
    window.speechSynthesis.speak(utterance);
  }

  function open(next: Mode | null) {
    window.speechSynthesis?.cancel();
    setMode(next);
    setRound(0);
    setResponses([]);
    setSpeechIssue("");
    if (next === "voice") speak(conversation[0].question);
  }

  function advance() {
    const next = round + 1;
    window.speechSynthesis?.cancel();
    setRound(next);
    if (mode === "voice" && conversation[next]) speak(conversation[next].question);
  }

  return <div className={styles.practice}>
    <div className={styles.mascotPanel}><Image src="/images/sia-mascot.png" width={160} height={160} sizes="160px" alt="SIA, your practice partner" /></div>
    {!mode ? <>
      <h2>Let’s Practice!</h2>
      <p>{introduction ?? "I will act as a learner. You introduce the program and answer my questions."}</p>
      <div className={styles.modeActions}>
        <Button color="primary" startContent={<Mic size={17}/>} onPress={() => open("voice")}>Start Voice Practice</Button>
        <Button variant="flat" startContent={<MessagesSquare size={17}/>} onPress={() => open("text")}>Text Practice</Button>
        <Button variant="flat" startContent={<FileText size={17}/>} onPress={() => open("scripts")}>Practice Scripts</Button>
      </div>
    </> : <section className={styles.session} aria-label="Practice session">
      <Button size="sm" variant="light" onPress={() => open(null)} startContent={<ArrowLeft size={15}/>}>Practice modes</Button>
      {mode === "scripts" ? <>
        <h2>Practice Scripts</h2>
        {conversation.map(turn => <article key={turn.question}><h3>{turn.question}</h3><p>{turn.guidance}</p></article>)}
      </> : prompt ? <>
        <p className={styles.counter}>Question {round + 1} of {conversation.length}</p>
        <h2 aria-live="polite">{prompt.question}</h2>
        {mode === "voice" ? <>
          <p>Answer aloud, then move to the next question. Your microphone stays off.</p>
          <Button variant="light" startContent={<Volume2 size={16}/>} onPress={() => speak(prompt.question)}>Hear the question</Button>
          {speechIssue && <Feedback>{speechIssue}</Feedback>}
        </> : <TextAreaField label="Your response" value={responses[round] ?? ""} maxLength={2400}
          onValueChange={value => setResponses(previous => [...previous.slice(0, round), value])} />}
        <Button color="primary" isDisabled={mode === "text" && !responses[round]?.trim()} onPress={advance}>
          {round === conversation.length - 1 ? "Review practice" : "Next question"}
        </Button>
      </> : <>
        <h2>Review your practice</h2>
        {conversation.map((turn, index) => <article key={turn.question}><h3>{turn.question}</h3>{responses[index] && <blockquote>{responses[index]}</blockquote>}<p>{turn.guidance}</p></article>)}
        {completion}
        <Button variant="flat" startContent={<RotateCcw size={15}/>} onPress={() => open(mode)}>Practice again</Button>
      </>}
    </section>}
  </div>;
}
