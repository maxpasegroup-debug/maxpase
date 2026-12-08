"use client";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import type { FutureChapters } from "@server/services/nicejobs/future-chapters";
import { publishFutureChapters, type IntroVideoActionState } from "@server/view-actions/ssr-function";
import { Link } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { SubmitButton } from "@client/components/ui/submit-button";
import { Feedback } from "@client/components/ui/feedback";

type JourneyPublicationProps = {
  chapters: FutureChapters;
  welcome?: FutureChapters[number];
  expected: string | null;
  realm: string;
  opportunityChapters?: { title: string; href?: string }[];
};

export function JourneyPublicationForm({ chapters, welcome, expected, realm, opportunityChapters }: JourneyPublicationProps) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (previous:IntroVideoActionState, data:FormData) => {
    const result = await publishFutureChapters(previous,data);
    if (result.message) router.refresh();
    return result;
  },{});
  return <section className="nj-workspace"><h2>Journey chapter text</h2><p>Edit the welcome chapter and previews here. Levels 2 and 3 use the titles and entry requirements from their opportunity versions.</p>
    <Form action={action} className="nj-form"><HiddenField name="expected" value={expected ?? ""}/><HiddenField name="realm" value={realm}/>
      {welcome && <fieldset><legend>Level 1</legend><TextField label="Welcome title" name="title1" defaultValue={welcome.title} minLength={3} maxLength={80} isRequired/><TextAreaField label="Welcome description" name="description1" defaultValue={welcome.description} minLength={8} maxLength={240} isRequired/></fieldset>}
      {opportunityChapters?.map((chapter, index) => <fieldset key={index + 2}><legend>Level {index + 2}</legend>
        <strong>{chapter.title}</strong>{chapter.href && <Link href={chapter.href}>View opportunity settings</Link>}
      </fieldset>)}
      {chapters.map((entry,index) => <fieldset key={index}><legend>Level {index+4}</legend>
        <TextField label="Title" name={"title"+(index+4)} defaultValue={entry.title} minLength={3} maxLength={80} isRequired/>
        <TextAreaField label="Preview" name={"description"+(index+4)} defaultValue={entry.description} minLength={8} maxLength={240} isRequired/></fieldset>)}
      <SubmitButton color="primary" pending={pending} pendingLabel="Publishing…">Publish chapter text</SubmitButton>
      {state.message && <Feedback tone="success">{state.message}</Feedback>}{state.error && <Feedback tone="danger">{state.error}</Feedback>}
    </Form></section>;
}
