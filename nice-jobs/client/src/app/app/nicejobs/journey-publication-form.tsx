"use client";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import type { FutureChapters } from "@server/services/nicejobs/future-chapters";
import { publishFutureChapters, type IntroVideoActionState } from "@server/view-actions/ssr-function";
import { Form } from "@client/components/ui/form";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Feedback } from "@client/components/ui/feedback";

export function JourneyPublicationForm({chapters,welcome,expected,realm}:{chapters:FutureChapters;welcome?:FutureChapters[number];expected:string|null;realm:string}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (previous:IntroVideoActionState, data:FormData) => {
    const result = await publishFutureChapters(previous,data);
    if (result.message) router.refresh();
    return result;
  },{});
  return <section className="nj-workspace"><h2>Journey chapter text</h2><p>The welcome chapter introduces the participant journey. Levels 4 and 5 appear as upcoming opportunities.</p>
    <Form action={action} className="nj-form"><HiddenField name="expected" value={expected ?? ""}/><HiddenField name="realm" value={realm}/>
      {welcome && <fieldset><legend>Level 1</legend><TextField label="Welcome title" name="title1" defaultValue={welcome.title} minLength={3} maxLength={80} isRequired/><TextAreaField label="Welcome description" name="description1" defaultValue={welcome.description} minLength={8} maxLength={240} isRequired/></fieldset>}
      {chapters.map((entry,index) => <fieldset key={index}><legend>Level {index+4}</legend>
        <TextField label="Title" name={"title"+(index+4)} defaultValue={entry.title} minLength={3} maxLength={80} isRequired/>
        <TextAreaField label="Preview" name={"description"+(index+4)} defaultValue={entry.description} minLength={8} maxLength={240} isRequired/></fieldset>)}
      <SubmitButton color="primary" pending={pending} pendingLabel="Publishing…">Publish chapter text</SubmitButton>
      {state.message && <Feedback tone="success">{state.message}</Feedback>}{state.error && <Feedback tone="danger">{state.error}</Feedback>}
    </Form></section>;
}
