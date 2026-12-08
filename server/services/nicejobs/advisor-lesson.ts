export type LessonResource = { title: string; kind: "text" | "link" | "file"; value: string };

export const pbaPracticeLesson = {
  title: "Explain the PBA programme",
  instructions: "A fictional student asks, “Would PBA suit me, and what would I learn?” Write the reply you would give. Ask about one learning goal, explain what you can confirm, and identify one detail you would check.",
  resources: [
    { title: "Programme overview", kind: "text", value: "PBA is offered by AIRA Startup Skool. Start by asking what the learner wants to achieve. Use the current programme guide to match their goal to a documented learning outcome. Confirm fees, dates and entry requirements against the latest approved materials." },
    { title: "Advisor FAQ", kind: "text", value: "How do I check whether PBA fits my goals? Describe one goal and ask the advisor to show where the programme covers it.\n\nWhat if a detail is missing? Tell the learner which detail you will check with the programme team before you follow up." },
  ] satisfies LessonResource[],
};
