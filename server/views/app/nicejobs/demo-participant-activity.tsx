import { randomUUID } from "node:crypto";
import type { ReactNode } from "react";
import { derive } from "@demo/engine";
import { demoProfile } from "@demo/participant-activity";
import { bundledIntroductions } from "@server/services/nicejobs/bundled-introductions";
import { demoCommandAction } from "@server/view-actions/ssr-function";
import { Link } from "@client/components/ui/navigation";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Button } from "@client/components/ui/primitives";
import { FormPendingLabel } from "@client/components/ui/pending-label";
import type { TimelineEntry } from "@client/lib/participant-calendar";
import { ActivityCalendar } from "./participant-calendar";
import type { DemoViewProps } from "./demo-finance";
import styles from "@client/app/app/nicejobs/overview.module.css";
import accountStyles from "@client/app/app/nicejobs/overview-account.module.css";

function Command({
  revision,
  command,
  href,
  label,
  children,
}: {
  revision: number;
  command: Record<string, unknown>;
  href: string;
  label: string;
  children?: ReactNode;
}) {
  return (
    <Form action={demoCommandAction} className="nj-form">
      <HiddenField name="revision" value={revision} />
      <HiddenField name="returnTo" value={href} />
      <HiddenField name="command" value={JSON.stringify(command)} />
      {children}
      <Button type="submit" color="primary">
        <FormPendingLabel>{label}</FormPendingLabel>
      </Button>
    </Form>
  );
}
export function DemoProfileEditor({ state, base, revision }: DemoViewProps) {
  const profile = demoProfile(state);
  const overviewHref = base + "?view=worker-profile";
  return (
    <section className={`${styles.card} ${accountStyles.editor}`} id="profile-preference" aria-labelledby="edit-profile-heading" tabIndex={-1}>
      <h2 id="edit-profile-heading">Edit personal details</h2>
      <Command
        href={overviewHref}
        revision={revision}
        command={{ type: "save-profile" }}
        label="Save changes"
      >
        <TextField
          name="name"
          label="Display name"
          defaultValue={profile.name}
          isRequired
          minLength={2}
          maxLength={80}
        />
        <TextField name="timezone" label="Timezone" defaultValue={profile.timezone} isRequired maxLength={64} />
        <ChoiceField
          name="language"
          label="Introduction recording language"
          defaultValue={profile.language}
          required
          options={bundledIntroductions.map((r) => ({ label: r.languageName, value: r.languageCode }))}
        />
      </Command>
      <Link href={overviewHref}>Cancel</Link>
    </section>
  );
}
export function DemoSupportRequests({ state, base, revision }: DemoViewProps) {
  return (
    <div className={styles.page}>
      <p>Requests in this rehearsal stay in your local demo.</p>
      <Command
        href={base + "?view=worker-help&topic=request"}
        revision={revision}
        command={{ type: "contact-support", key: randomUUID() }}
        label="Save demo request"
      >
        <TextField name="subject" label="Subject" isRequired minLength={3} maxLength={100} />
        <TextAreaField name="message" label="How can we help?" isRequired minLength={10} maxLength={1500} />
      </Command>
      <h3>My requests</h3>
      {state.experience?.requests?.length ? (
        state.experience.requests.map((r) => (
          <div key={r.key}>
            <strong>{r.subject}</strong>
            <p>{r.message}</p>
            <small>Open · {r.at.slice(0, 10)}</small>
          </div>
        ))
      ) : (
        <p>No requests yet.</p>
      )}
    </div>
  );
}
export function DemoNotices({ state, revision, base }: DemoViewProps) {
  return (
    <div className={styles.page}>
      <h1 className={styles.heading}>Notifications</h1>
      {!state.admissions.length && <p>No admission updates yet.</p>}
      {[...state.admissions].reverse().map((a) => {
        const read = state.experience?.readNotices?.includes(a.id) ?? false;
        return (
          <section key={a.id} id={"notification-" + a.id} className={styles.card}>
            <h2>
              {a.learner} ·{" "}
              {a.reversal
                ? "Verification reversed"
                : a.status === "verified"
                  ? "Admission verified"
                  : "Awaiting verification"}
            </h2>
            <p>
              {read ? "Read" : "Unread"} · {(a.reversal?.at ?? a.verifiedAt ?? a.submittedAt).slice(0, 10)}
            </p>
            <div className={styles.actions}>
              <Link href={base + "?view=admission-tracker"}>Open tracker</Link>
              <Command
                revision={revision}
                href={base + "?view=notifications"}
                command={{ type: "notice-read", id: a.id, read: !read }}
                label={read ? "Mark unread" : "Mark read"}
              />
            </div>
          </section>
        );
      })}
    </div>
  );
}
export function DemoCalendar({ state, base, query }: DemoViewProps) {
  const entries: TimelineEntry[] = [];
  for (const m of derive(state).missions)
    for (const task of m.tasks) {
      if (task.completedAt)
        entries.push({
          id: task.id,
          at: task.completedAt,
          title: task.title,
          kind: "Learning",
          href: base + "?" + new URLSearchParams({ view: "mission-details", mission: m.id, task: task.id }),
        });
    }
  for (const a of state.admissions)
    entries.push({
      id: a.id,
      at: a.reversal?.at ?? a.verifiedAt ?? a.submittedAt,
      title: a.learner + " · " + (a.reversal ? "reversal" : a.status),
      kind: "Admission",
      href: base + "?view=admission-tracker",
    });
  for (const a of state.assignments)
    entries.push({
      id: a.id,
      at: a.acceptedAt,
      title: "Assignment accepted · " + a.opportunityId,
      kind: "Assignment",
      href: base + "?view=opportunity-agreement",
    });
  return (
    <ActivityCalendar
      {...{ base, query, entries }}
      now={new Date(state.clock)}
      timezone={demoProfile(state).timezone}
    />
  );
}
