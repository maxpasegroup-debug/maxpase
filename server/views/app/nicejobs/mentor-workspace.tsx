import { Check, GraduationCap, MessagesSquare, Compass } from "lucide-react";
import { Anchor } from "@client/components/ui/navigation";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { MentorScenarioEditor, type ReviewAction } from "@client/app/app/nicejobs/mentor-scenario-editor";
import styles from "@client/app/app/nicejobs/mentor-scenarios.module.css";
import { mentorControl, mentorTopic } from "@server/services/nicejobs/mentor-control";
import { practiceGuides } from "@server/services/nicejobs/participant-practice";

const topics = {
  communication: { Icon: MessagesSquare, audience: "General practice" },
  aira: { Icon: GraduationCap, audience: "Academic Advisor" },
  nidus: { Icon: Compass, audience: "Defence Career Mentor" },
};

export async function MentorWorkspace({ userId, realm, base, query }: {
  userId: string; realm: string; base: string; query: Record<string, string | string[] | undefined>;
}) {
  const topic = mentorTopic.catch("communication").parse(query.topic);
  const { current, staff } = await mentorControl.read(userId, topic, true);
  if (!staff) return null;

  const { state, mayEdit, mayReview, mayPublish } = staff;
  const { draft, previous } = state;
  const isAuthor = Boolean(draft && staff.personId === draft.authorPersonId);
  const actions: ReviewAction[] = [];
  if (draft?.submitted && mayReview && !isAuthor) {
    if (mayPublish) actions.push({ operation: "PUBLISH", label: "Approve and publish" });
    actions.push({ operation: "RETURN", label: "Return for editing" });
  }
  if (draft && !draft.submitted && mayEdit && isAuthor) {
    actions.push({ operation: "SUBMIT", label: "Submit for independent review" });
  }
  if (mayEdit && previous && !draft) {
    actions.push({ operation: "RESTORE", label: `Restore version ${previous.version} as a draft` });
  }

  const topicHref = niceJobsControlHref(base, "mentor-control", query);
  return <section className={styles.page} aria-labelledby="mentor-title">
    <h1 id="mentor-title">Mentor practice scenarios</h1>
    <nav className={styles.topics} aria-label="Scenario topics">
      {mentorTopic.options.map(key => {
        const { Icon, audience } = topics[key];
        return <Anchor key={key} href={topicHref + "&topic=" + key} aria-current={topic === key ? "page" : undefined}>
          <span className={styles.topicIcon}><Icon size={20} aria-hidden="true"/></span>
          <span className={styles.topicName}><strong>{practiceGuides[key].title}</strong><small>{audience}</small></span>
          {key === topic && <Check size={16} className={styles.selectedIcon} aria-hidden="true"/>}
        </Anchor>;
      })}
    </nav>
    <MentorScenarioEditor key={topic + "-" + state.revision} realm={realm} topic={topic} revision={state.revision}
      savedGuide={draft?.guide ?? current.guide} publishedVersion={current.version} publishedEnabled={current.guide.enabled}
      draftStatus={draft ? (draft.submitted ? "submitted" : "draft") : "none"} isAuthor={isAuthor}
      canEdit={mayEdit && !draft?.submitted} actions={actions}/>
  </section>;
}
