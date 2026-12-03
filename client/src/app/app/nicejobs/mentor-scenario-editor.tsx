"use client";

import { useState } from "react";
import { BookOpen, CheckCircle2, CirclePause, Eye, FilePenLine, GitPullRequest } from "lucide-react";
import type { MentorGuide, MentorOperation, MentorTopic } from "@server/services/nicejobs/mentor-control";
import { Button, Checkbox } from "@client/components/ui/primitives";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { MentorScenarioForm } from "./mentor-scenario-form";
import { OverviewPractice } from "./overview-opportunity-practice";
import styles from "./mentor-scenarios.module.css";

export type ReviewAction = { operation: Exclude<MentorOperation, "SAVE">; label: string };
type EditorProps = {
  realm: string; topic: MentorTopic; revision: number;
  savedGuide: MentorGuide; publishedVersion: number; publishedEnabled: boolean;
  draftStatus: "none" | "draft" | "submitted"; isAuthor: boolean; canEdit: boolean; actions: ReviewAction[];
};

const draftLabels = { none: "No draft", draft: "Draft in progress", submitted: "Awaiting review" };

export function MentorScenarioEditor({ realm, topic, revision, savedGuide, publishedVersion, publishedEnabled,
  draftStatus, isAuthor, canEdit, actions }: EditorProps) {
  const [guide, setGuide] = useState(savedGuide);
  const [preview, setPreview] = useState(false);
  const dirty = guide.title !== savedGuide.title || guide.introduction !== savedGuide.introduction ||
    guide.enabled !== savedGuide.enabled || guide.turns.some((turn, i) =>
      turn.question !== savedGuide.turns[i].question || turn.guidance !== savedGuide.turns[i].guidance);
  const previewReady = guide.introduction.trim() && guide.turns.every(turn => turn.question.trim() && turn.guidance.trim());
  const common = { realm, topic, revision };

  function editRound(index: number, field: "question" | "guidance", value: string) {
    setGuide(previous => ({
      ...previous, turns: previous.turns.map((turn, i) => i === index ? { ...turn, [field]: value } : turn),
    }));
  }

  const outline = <>
    <div className={styles.basics}>
      {canEdit ? <>
        <TextField name="title" label="Scenario title" value={guide.title} minLength={3} maxLength={100} isRequired
          onValueChange={title => setGuide(previous => ({ ...previous, title }))}/>
        <TextAreaField name="introduction" label="Participant introduction" value={guide.introduction} minRows={2}
          minLength={8} maxLength={500} isRequired onValueChange={introduction => setGuide(previous => ({ ...previous, introduction }))}/>
      </> : <><h3>Participant introduction</h3><p>{guide.introduction}</p></>}
    </div>
    <div className={styles.rounds}>
      <h3>Practice rounds</h3>
      {guide.turns.map((turn, i) => <fieldset key={i} className={styles.round}>
        <legend>Round {i + 1}</legend>
        {canEdit ? <div className={styles.pair}>
          <TextAreaField name={"question" + i} label="Learner question" value={turn.question} minRows={3}
            minLength={5} maxLength={320} isRequired onValueChange={value => editRound(i, "question", value)}/>
          <TextAreaField name={"guidance" + i} label="Coaching guidance" value={turn.guidance} minRows={3}
            minLength={5} maxLength={600} isRequired onValueChange={value => editRound(i, "guidance", value)}/>
        </div> : <dl className={styles.pair}>
          <div><dt>Learner question</dt><dd>{turn.question}</dd></div>
          <div><dt>Coaching guidance</dt><dd>{turn.guidance}</dd></div>
        </dl>}
      </fieldset>)}
    </div>
    {canEdit && <div className={styles.setting}><Checkbox name="enabled" value="on" isSelected={guide.enabled}
      onValueChange={enabled => setGuide(previous => ({ ...previous, enabled }))}>Enable practice for participants when published</Checkbox></div>}
  </>;

  let nextStep = "";
  if (dirty) nextStep = "Save your changes before sending this version for review.";
  else if (draftStatus === "none" && canEdit) nextStep = "Save a draft to start an independent review.";
  else if (draftStatus === "submitted" && isAuthor) nextStep = "A different reviewer must approve your submission.";
  else if (draftStatus === "submitted") nextStep = "Preview the submitted scenario before review.";
  else if (draftStatus === "draft" && !isAuthor) nextStep = "Only the author of the saved draft can submit it.";

  return <div className={styles.layout}>
    <section className={styles.scenario} aria-labelledby="scenario-name">
      <header className={styles.scenarioHeader}>
        <h2 id="scenario-name">{preview && guide.title.trim() ? guide.title : savedGuide.title}</h2>
        <span className={styles.subtle}>{guide.turns.length} practice rounds</span>
      </header>
      <div className={styles.views} role="group" aria-label="Scenario view">
        <Button type="button" aria-pressed={!preview} onPress={() => setPreview(false)} variant="light">
          <BookOpen size={16} aria-hidden="true"/>Scenario details
        </Button>
        <Button type="button" aria-pressed={preview} onPress={() => setPreview(true)} variant="light">
          <Eye size={16} aria-hidden="true"/>Participant preview
        </Button>
      </div>
      {preview ? <div className={styles.preview}>
        <p className={styles.previewSource}>{dirty ? "Previewing unsaved changes" : draftStatus === "none" ? `Previewing published version ${publishedVersion}` : "Previewing the saved draft"}</p>
        {previewReady ? <OverviewPractice conversation={guide.turns} introduction={guide.introduction}/> :
          <p>Enter the introduction, learner questions and coaching guidance to try the scenario.</p>}
      </div> : null}
      {/* Keep the form mounted so previewing never interrupts an in-flight save. */}
      <div hidden={preview}>
        {canEdit ? <MentorScenarioForm {...common} operation="SAVE" label="Save draft">
          {outline}
        </MentorScenarioForm> : outline}
      </div>
    </section>

    <aside className={styles.publication} aria-labelledby="mentor-publication">
      <h2 id="mentor-publication"><GitPullRequest size={18} aria-hidden="true"/>Publication</h2>
      <dl className={styles.liveFacts}>
        <div><dt>Published version</dt><dd>Version {publishedVersion}</dd></div>
        <div><dt>Participant access</dt><dd className={styles.availability} data-enabled={publishedEnabled}>
          {publishedEnabled ? <CheckCircle2 size={14} aria-hidden="true"/> : <CirclePause size={14} aria-hidden="true"/>}
          {publishedEnabled ? "Available" : "Paused"}
        </dd></div>
      </dl>
      <div className={styles.review}>
        <h3><FilePenLine size={15} aria-hidden="true"/>{draftLabels[draftStatus]}</h3>
        {draftStatus !== "none" && <p>After publication, participant practice will be {savedGuide.enabled ? "available" : "paused"}.</p>}
        {nextStep && <p>{nextStep}</p>}
        {actions.map(action => <MentorScenarioForm key={action.operation} {...common} {...action} disabled={dirty}/>)}
      </div>
    </aside>
  </div>;
}
