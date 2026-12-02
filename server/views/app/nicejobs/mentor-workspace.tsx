import { Checkbox } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import { TextAreaField, TextField } from "@client/components/ui/form-fields";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { mentorControl, mentorTopic } from "@server/services/nicejobs/mentor-control";
import { practiceGuides } from "@server/services/nicejobs/participant-practice";
import { MentorScenarioForm } from "@client/app/app/nicejobs/mentor-scenario-form";
import { OverviewPractice } from "@client/app/app/nicejobs/overview-opportunity-practice";

export async function MentorWorkspace({ userId, realm, base, query }: { userId: string; realm: string; base: string; query: Record<string, string | string[] | undefined> }) {
  const topic = mentorTopic.catch("communication").parse(query.topic);
  const { current, staff } = await mentorControl.read(userId, topic, true);
  if (!staff) return null;
  const { state, mayEdit, mayReview, mayPublish } = staff;
  const draft = state.draft, guide = draft?.guide ?? current.guide, common = { realm, topic, revision: state.revision };
  return <section className="nj-workspace"><h1>Mentor practice scenarios</h1>
    <nav aria-label="Scenario topics" className="nj-boss-subnav">{mentorTopic.options.map(key =>
      <Link key={key} href={niceJobsControlHref(base, "mentor-control", query) + "&topic=" + key} aria-current={key === topic ? "page" : undefined}>{practiceGuides[key].title}</Link>)}</nav>
    <h2>{current.guide.title}</h2><p>Published version {current.version} · {current.guide.enabled ? "Available to eligible participants" : "Paused"}{draft && (draft.submitted ? " · Awaiting independent review" : " · Draft in progress")}</p>
    <details><summary>Preview {draft ? "draft" : "published"} scenario</summary>
      <OverviewPractice key={topic + state.revision} conversation={guide.turns} introduction={guide.introduction}/></details>
    {mayEdit && !draft?.submitted && <MentorScenarioForm key={topic + state.revision} {...common} operation="SAVE" label="Save draft">
      <TextField name="title" label="Scenario title" defaultValue={guide.title} maxLength={100} isRequired/>
      <TextAreaField name="introduction" label="Participant introduction" defaultValue={guide.introduction} maxLength={500} isRequired/>
      {guide.turns.map((turn, i) => <fieldset key={i}><legend>Practice round {i + 1}</legend>
        <TextAreaField name={"question" + i} label="Learner question" defaultValue={turn.question} maxLength={320} isRequired/>
        <TextAreaField name={"guidance" + i} label="Approved coaching guidance" defaultValue={turn.guidance} maxLength={600} isRequired/></fieldset>)}
      <Checkbox name="enabled" value="on" defaultSelected={guide.enabled}>Enable practice for this topic when published</Checkbox>
    </MentorScenarioForm>}
    {mayEdit && draft && !draft.submitted && staff.personId === draft.authorPersonId && <MentorScenarioForm {...common} operation="SUBMIT" label="Submit for independent review"/>}
    {mayReview && draft?.submitted && staff.personId !== draft.authorPersonId && <>
      {mayPublish && <MentorScenarioForm {...common} operation="PUBLISH" label="Approve and publish"/>}
      <MentorScenarioForm {...common} operation="RETURN" label="Return for editing"/></>}
    {mayEdit && state.previous && !draft && <MentorScenarioForm {...common} operation="RESTORE" label={"Restore version " + state.previous.version + " as a draft"}/>}
  </section>;
}
