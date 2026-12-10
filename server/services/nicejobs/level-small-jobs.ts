export type LevelSmallJob = { title: string; description: string; dueInDays: number; evidenceRequired?: boolean };

// Small, concrete work the accepted participant can start immediately in their level.
export function defaultLevelJobs(templateCode: string): LevelSmallJob[] {
  if (templateCode === "JOB-DCM") return [
    { title: "Review three learner career profiles", description: "Open three learner profiles from today’s queue and note the pathway each one is exploring.", dueInDays: 1 },
    { title: "Answer two mentor questions", description: "Reply to two learner questions with a source for the requirement you cite.", dueInDays: 2 },
    { title: "Record today’s guidance summary", description: "Write a short summary of the guidance you gave and any next step you promised.", dueInDays: 3 },
  ];
  if (templateCode === "JOB-001") return [
    { title: "Contact five new learner enquiries", description: "Call or message five learners from today’s enquiry list and record their interest.", dueInDays: 1 },
    { title: "Prepare two admission files for review", description: "Check which requested documents are present for two learners and send the files to the admission reviewer.", dueInDays: 2 },
    { title: "Share your daily follow-up summary", description: "Summarise today’s conversations and the follow-up each learner needs.", dueInDays: 3 },
  ];
  return [
    { title: "Review today’s assigned enquiries", description: "Open your queue, read each enquiry and mark the next action.", dueInDays: 1 },
    { title: "Complete one follow-up", description: "Follow up with one learner and record the result.", dueInDays: 2 },
    { title: "Log your daily work summary", description: "Write what you completed today and what needs attention next.", dueInDays: 3 },
  ];
}
