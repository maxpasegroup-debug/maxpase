"use client";

import { BriefcaseBusiness, GraduationCap, House, Pencil, Search, Store, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Feedback } from "@client/components/ui/feedback";
import { Form } from "@client/components/ui/form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Button } from "@client/components/ui/primitives";
import { SubmitButton } from "@client/components/ui/submit-button";
import { aboutYouLabels } from "@client/lib/about-you-labels";
import type { AboutYou } from "@server/services/nicejobs/candidate-about-you";
import { saveAboutYou } from "@server/view-actions/ssr-function";
import styles from "./participant-profile.module.css";

const icons = { STUDENT: GraduationCap, LOOKING_FOR_WORK: Search, CURRENTLY_EMPLOYED: BriefcaseBusiness,
  HOMEMAKER: House, SELF_EMPLOYED: Store, OTHER: UserRound };

export function ProfileSituation({ current, options }: { current: AboutYou | null; options: readonly AboutYou[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const editing = draft !== null;
  const editButton = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  const interacted = useRef(false);
  const heading = useId();
  const Icon = current ? icons[current] : UserRound;
  const [, action, pending] = useActionState(async (_: null, form: FormData) => {
    const result = await saveAboutYou({}, form);
    if (result.error) setError(result.error);
    if (result.message) {
      setSavedMessage("Current situation updated.");
      setDraft(null);
      router.refresh();
    }
    return null;
  }, null);

  useEffect(() => {
    if (!interacted.current) return;
    const control = editing ? section.current?.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]') : editButton.current;
    control?.focus();
  }, [editing]);

  return <section ref={section} className={styles.situation} aria-labelledby={heading}>
    <div className={styles.situationRow}>
      <span className={styles.situationIcon} aria-hidden="true"><Icon size={22}/></span>
      <div><h3 id={heading}>Current situation</h3><p>{current ? aboutYouLabels[current] : "Not provided"}</p></div>
      {!editing && <Button ref={editButton} type="button" variant="bordered" className={styles.situationEdit}
        aria-label={current ? "Edit current situation" : "Add current situation"} startContent={<Pencil size={14} aria-hidden="true"/>}
        onPress={() => { interacted.current = true; setError(""); setSavedMessage(""); setDraft(current ?? ""); }}>
        {current ? "Edit" : "Add"}
      </Button>}
    </div>
    {editing && <Form action={action} className={styles.situationForm} aria-busy={pending}>
      <HiddenField name="mode" value="PROFILE"/>
      <div className={styles.situationField}>
        <span aria-hidden="true">New situation</span>
        <ChoiceField aria-label="New situation" name="aboutYou" placeholder="Select your situation" required
          options={options.map(value => ({ value, label: aboutYouLabels[value] }))}
          value={draft} disabled={pending} onValueChange={setDraft}/>
      </div>
      <div className={styles.situationActions}>
        <Button type="button" variant="light" isDisabled={pending} onPress={() => setDraft(null)}>Cancel</Button>
        <SubmitButton color="primary" pending={pending} pendingLabel="Saving…" isDisabled={!draft || draft === current}>Save</SubmitButton>
      </div>
      {error && <Feedback tone="danger">{error}</Feedback>}
    </Form>}
    <span className="sr-only" role="status">{savedMessage}</span>
  </section>;
}
