import { Disclosure } from "@client/components/ui/disclosure";
import { Card, CardBody } from "@client/components/ui/primitives";
import { dailyAvailabilityLabel, durationInHours } from "@client/lib/daily-availability";
import type { journeyProfile } from "@server/services/nicejobs/journey-profile";

export function JourneyPlan({ plan }: { plan: NonNullable<ReturnType<typeof journeyProfile>["plan"]> }) {
  const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
  return <Card as="section" shadow="sm"><CardBody className="gap-4 p-5">
    <header><h2>Your 30-day plan</h2><p>{plan.title}</p></header>
    <dl className="nj-detail"><dt>Monthly aspiration</dt><dd>{rupees.format(plan.target)}</dd>
      {plan.focus && <><dt>Mentor’s focus for daily practice</dt><dd>{plan.focus}</dd></>}<dt>Daily time</dt><dd>{dailyAvailabilityLabel(plan.minutes)}</dd><dt>Why you’re working towards this</dt><dd>{plan.reason}</dd>
      {plan.admissions !== null && plan.estimateMinor !== null && <><dt>Qualifying admissions for this target</dt><dd>{plan.admissions}</dd>
      <dt>Illustrative incentive</dt><dd>{rupees.format(Number(plan.estimateMinor) / 100)} under {plan.policy}</dd></>}</dl>
    {plan.admissions === null && <p>No admissions estimate is available for this goal under the current published terms.</p>}
    <ol className="grid gap-3">{plan.milestones.map(week => <li key={week.day}><strong>By day {week.day}</strong><p>{week.activity}</p>{week.admissions !== null && <small>Illustrative cumulative target · {week.admissions} qualifying admissions</small>}</li>)}</ol>
    <Disclosure title="Daily learning and activity plan"><ol>{plan.daily.map(task => <li key={task.day}>Day {task.day} · {task.title} · {durationInHours(task.minutes)}</li>)}</ol><p>Open Today for the next unlocked activity. Assigned work and reviewer feedback determine when you can advance.</p></Disclosure>
    <small>Actual earnings depend on verified outcomes and the applicable incentive policy.</small>
  </CardBody></Card>;
}
