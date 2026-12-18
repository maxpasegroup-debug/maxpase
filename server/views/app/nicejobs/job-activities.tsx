import { ArrowLeft } from "lucide-react";
import { Feedback } from "@client/components/ui/feedback";
import { Link } from "@client/components/ui/navigation";
import { onboardingService } from "@server/services/nicejobs/onboarding";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import type { employeeService } from "@server/services/nicejobs/employee";
import type { ParticipantLevel } from "@server/services/nicejobs/participant-levels";
import type { OverviewPageProps } from "./overview-types";
import { jobLevelHref } from "./job-levels-home";
import { TrainingDetail, WorkDetail } from "./overview-journey";
import s from "@client/app/app/nicejobs/overview-journey.module.css";
import u from "@client/app/app/nicejobs/training-detail.module.css";

type OwnedTask = Awaited<ReturnType<typeof employeeService.ownTask>>;

export async function JobActivity({ props, level, number, work }: {
  props: OverviewPageProps; level: ParticipantLevel; number: number; work?: OwnedTask | null;
}) {
  const { base, context, userId, query } = props;
  const scoped = { ...props, query: { ...query, job: level.jobKey } };
  const reference = level.training?.reference;
  const back = jobLevelHref(base, level) + "&tool=lessons";
  let content;
  if (query.task) {
    if (work && level.assignment?.id === work.assignmentId) content = <WorkDetail props={scoped} {...work}/>;
  } else if (reference && (!query.reference || query.reference === reference)) {
    if (typeof query.activity === "string") {
      const activityId = query.activity;
      const record = await dashboardRead(() => onboardingService.detail(userId, reference, true, undefined, {activityId}), "workspace_training");
      const activity = record.data?.progress.find(row => row.id === activityId);
      if (record.data && activity) content = <TrainingDetail props={scoped} detail={record.data} activity={activity}/>;
    } else if (query.tool === "training-record") {
      const { OnboardingWorkspace } = await import("./onboarding-workspace");
      return <OnboardingWorkspace userId={userId} realm="jobs" base={base} navigation={context.navigation.data?.training}
        query={{ ...scoped.query, view:"my-onboarding", reference }}/>;
    }
  }
  return <section className={s.page + " " + u.page}>
    <Link className={s.back} href={back}><ArrowLeft size={16}/>Level {number} · {level.name}</Link>
    {content ?? <Feedback>This activity is unavailable for this job.</Feedback>}
  </section>;
}
