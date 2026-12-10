export type OpportunityId = "aira" | "nidus";
export type LevelId = `level-${1 | 2 | 3 | 4 | 5}`;
export type DemoTaskType = "watch-video" | "read-content" | "complete-quiz" | "practice-ai" | "submit-activity" | "record-enquiry" | "track-application" | "verify-admission" | "accept-agreement";
export type DemoMissionCategory = "Orientation" | "Learning" | "Readiness" | "Practice" | "Assignment" | "Outreach" | "Admissions";
export type DemoTask = {
  id: string; missionId: string; title: string; type: DemoTaskType; instructions: string[]; primaryAction: string;
  quizId?: string; practiceId?: string; admissionsRequired?: number;
};
export type DemoMission = {
  id: string; levelId: LevelId; title: string; description: string; category: DemoMissionCategory; minutes: number; required: boolean;
  prerequisites: string[]; instructions: string[]; resourceIds: string[]; tasks: DemoTask[]; completionCriteria: string; verificationMethod: string; primaryAction: string;
};
export type DemoLevel = {
  id: LevelId; number: number; title: string; role: string; opportunityId: OpportunityId | null; about: string; objectives: string[]; teaser: string;
  publication: "published" | "coming-soon";
  activatesOnAssignment?: boolean;
};
export type DemoOpportunity = { id: OpportunityId; code: string; title: string; role: string; levelId: LevelId; assignmentTerms: string[] };
export type DemoResource = { id: string; title: string; topic: string; body: string[] };
export const demoQuizPolicy = { maxAttempts: 3 } as const;
export type DemoQuiz = { id: string; question: string; options: string[]; correctIndex: number; explanation: string };
export type DemoPractice = { id: string; title: string; turns: { question: string; guidance: string }[] };

export const participant = {
  id: "demo-rahul-k", name: "Rahul K", email: "rahul.k@example.invalid", timezone: "Asia/Kolkata", monthlyTarget: 50_000,
  situation: "Final-year student", education: "Undergraduate commerce student", location: "Pune", availability: "Weekday evenings and Saturday mornings"
};

export const opportunities: DemoOpportunity[] = [
  { id: "aira", code: "JOB-001", title: "AIRA Startup Skool", role: "Academic Advisor", levelId: "level-2", assignmentTerms: [
    "Help interested learners explore PBA using the program brief. Route questions about current fees, entry requirements and dates to the program counsellor.",
    "Use the agreed follow-up channel, record the learner’s request once and keep its application reference with the referral.",
    "Demo earnings are calculated from eligible admissions verified by the reviewing team. Counselling requests and applications are earlier pipeline stages."
  ] },
  { id: "nidus", code: "JOB-DCM", title: "Nidus Academy", role: "Defence Career Mentor", levelId: "level-3", assignmentTerms: [
    "Help a candidate and their family organise questions about preparation pathways. Refer entry criteria and current notices to the academy counsellor.",
    "Request permission before arranging a call. Record the candidate’s own interest and use one application reference for each application.",
    "Accepting this demo assignment adds a second opportunity. Eligible, verified admissions from either assignment contribute to the same monthly demo tier."
  ] }
];

export const levels: DemoLevel[] = [
  { id: "level-1", number: 1, publication: "published", title: "Welcome to NICEJOBS", role: "Participant", opportunityId: null,
    about: "Follow a learner request from the first conversation to an independently verified admission, then prepare Rahul’s participant profile.",
    objectives: ["Complete orientation and the participant profile", "Set a monthly earning target", "Distinguish enquiries, applications and verified admissions"], teaser: "" },
  { id: "level-2", number: 2, publication: "published", title: "AIRA Startup Skool", role: "Academic Advisor", opportunityId: "aira",
    about: "Help prospective PBA learners make an informed decision, arrange counselling with permission and follow their applications through review.",
    objectives: ["Complete Academic Advisor readiness and accept the assignment", "Practise an accurate PBA introduction", "Achieve three verified eligible AIRA admissions"], teaser: "" },
  { id: "level-3", number: 3, publication: "published", activatesOnAssignment: true, title: "Nidus Academy", role: "Defence Career Mentor", opportunityId: "nidus",
    about: "Build on Rahul’s advisory experience by guiding candidates and parents through a separate academy preparation enquiry.",
    objectives: ["Learn the scope of the mentor role", "Pass readiness and accept the Nidus assignment", "Support an eligible verified admission alongside the AIRA opportunity"], teaser: "" },
  { id: "level-4", number: 4, publication: "coming-soon", title: "Future Opportunity", role: "", opportunityId: null, about: "This chapter is reserved for a future NICEJOBS opportunity.", objectives: [], teaser: "The next chapter will appear here when NICEJOBS publishes it." },
  { id: "level-5", number: 5, publication: "coming-soon", title: "Future Opportunity", role: "", opportunityId: null, about: "A later chapter of the opportunity journey.", objectives: [], teaser: "A future opportunity is waiting to be revealed." }
];

export const resources: DemoResource[] = [
  { id: "journey-guide", title: "Rahul’s first journey", topic: "basics", body: ["Start in My Journey to see the open level. Select its flag to read the role, then open its missions.", "Each mission explains the evidence that completes it. Tick off an orientation activity after doing it; admission milestones update from their verification records."] },
  { id: "participant-profile", title: "Participant planning card", topic: "basics", body: ["Rahul is finishing a commerce degree in Pune. He can reserve weekday evenings for follow-ups and Saturday mornings for counselling coordination.", "Choose a realistic work window and identify one personal planning target. Use fictional details throughout this rehearsal."] },
  { id: "earnings-guide", title: "Read the monthly ledger", topic: "basics", body: ["The monthly plan compares an earning target with cumulative verified earnings. Open My Earnings to inspect the configured demo tiers.", "A pending application can change the estimate if it is later approved. The verified total changes only after an eligible admission is verified in that cycle.", "A new month starts a fresh count across active opportunities. Completed training and unlocked levels carry forward."] },
  { id: "aira-brief", title: "Academic Advisor briefing", topic: "aira", body: ["Start by asking what the learner would like to explore through startup learning. Reflect one priority back before discussing PBA.", "Use the program team’s latest material for fees, dates and eligibility. Record unanswered questions and offer a counsellor call with permission."] },
  { id: "pba-conversation", title: "PBA conversation notes", topic: "aira", body: ["Meera is interested in developing an idea and wants to compare her available study time with the program schedule. Ask which part of her idea she wants to investigate first.", "Explain how to access the current program information and collect the questions that need a counsellor. Close by asking whether she would like the information or a follow-up."] },
  { id: "communications", title: "Approved communication checklist", topic: "communication", body: ["Identify yourself and the opportunity. Ask how the learner prefers to receive information and get permission for the next contact.", "Quote only details in the current program information. Refer fee, admission, selection or outcome questions to the responsible team.", "Keep concise notes about the learner’s question and agreed next step. Omit identity documents, bank details and unrelated personal information."] },
  { id: "assignment-brief", title: "Before accepting an assignment", topic: "basics", body: ["Check the opportunity name, responsibilities, communication limits and where questions go. The demo agreement applies to the named opportunity only.", "Reviewing a brief and accepting it are separate steps. Acceptance is recorded once against the specific opportunity."] },
  { id: "enquiry-card", title: "Consent and enquiry card", topic: "outreach", body: ["Fictional example: a learner asks for a PBA overview and agrees to one follow-up on Saturday. Note the opportunity, the request, the preferred contact window and consent.", "Search the demo register first. Reuse the existing enquiry reference if this learner is already in the same opportunity pipeline."] },
  { id: "counselling-card", title: "Counselling handoff checklist", topic: "communication", body: ["Include the enquiry reference, the question in the learner’s own words and the time they agreed to be contacted.", "The counsellor answers questions from published material. Record the agreed next step and check the learner still wants a follow-up."] },
  { id: "application-path", title: "Application and verification checklist", topic: "outreach", body: ["Link the application to its original enquiry and opportunity. Record the reference when the learner decides to apply.", "A submission enters the review queue. An independent reviewer checks eligibility, opportunity attribution and the application reference before confirming an admission.", "Follow one application through the ledger. A repeated verification for the same admission must not create additional earnings."] },
  { id: "nidus-brief", title: "Defence Career Mentor briefing", topic: "nidus", body: ["A candidate may have questions about academy preparation, official entry routes and the difference between training and selection. Begin by asking what they have explored already.", "Describe the academy’s support only within current program material. Take eligibility or selection questions to the academy counsellor and refer official-entry questions to the relevant published notice."] },
  { id: "family-conversation", title: "A student and parent conversation", topic: "nidus", body: ["Fictional case: Dev wants to understand preparation options, while a parent asks whether enrolment ensures selection. Invite each person to state one question.", "Summarise both questions. Explain that the selection decision belongs to the relevant authority and offer a counselling appointment to discuss preparation."] }
];

export const quizzes: DemoQuiz[] = [
  { id: "orientation-check", question: "Which event increases Rahul’s verified monthly earnings?", options: ["A learner requests the brochure", "The reviewer verifies an eligible admission", "A counselling slot is reserved"], correctIndex: 1, explanation: "The verified ledger uses the reviewer’s eligible admission record. An enquiry or a booked call is a pipeline event." },
  { id: "advisor-check", question: "A learner asks for a fee that is missing from your program brief. How should you respond?", options: ["Check the current published fee with the program team and agree when to follow up", "Estimate a fee based on a previous cohort", "Ask for a deposit before confirming"], correctIndex: 0, explanation: "The program team confirms current fees. The advisor records the question and follows up with permission." },
  { id: "communication-check", question: "Meera wants time to think. Which follow-up respects her preference?", options: ["Register her as admitted", "Book a call and tell her afterwards", "Ask whether she wants a follow-up and record the time she chooses"], correctIndex: 2, explanation: "The learner chooses whether and when to continue. A conversation alone does not create an admission." },
  { id: "mentor-check", question: "A parent asks whether joining academy preparation guarantees selection. What is the next step?", options: ["Promise selection if attendance is high", "Explain the scope of preparation and offer the current official information", "Record an admission for the parent and candidate"], correctIndex: 1, explanation: "The mentor helps the family find accurate preparation information. Selection decisions belong to the responsible authority." }
];

export const practiceScenarios: DemoPractice[] = [
  { id: "aira-learner", title: "Meera explores PBA", turns: [
    { question: "I have an idea for a small business. What would you ask me first?", guidance: "Ask which problem Meera wants to solve and what she hopes to learn. Reflect one of her priorities back to her." },
    { question: "My classes finish late. Do you know the exact schedule and fee?", guidance: "Offer to check the current program information. Ask which evenings work for her and record the question for counselling." },
    { question: "Could I read about it before deciding?", guidance: "Offer the current brief. Ask if she wants a call afterwards and let her choose the time." }
  ] },
  { id: "nidus-family", title: "Dev and his parent compare preparation options", turns: [
    { question: "I am exploring a defence career. Where would you suggest I begin?", guidance: "Ask what Dev has read and which pathway interests him. Offer the current program and official entry information." },
    { question: "As his parent, I want to know if joining guarantees his selection.", guidance: "Explain the academy’s preparation role and that the relevant authority makes the selection. Offer to verify the current process." },
    { question: "Can we speak to someone about his study hours together?", guidance: "Ask permission to share those questions with the academy counsellor. Agree a contact window with the family." }
  ] }
];

type TaskContent = Pick<DemoTask, "type" | "title" | "instructions" | "quizId" | "practiceId" | "admissionsRequired">;
const actions: Record<DemoTaskType, string> = {
  "watch-video": "Complete introduction", "read-content": "Mark as read", "complete-quiz": "Submit answer", "practice-ai": "Finish rehearsal",
  "submit-activity": "Submit activity", "record-enquiry": "Record enquiry", "track-application": "Track application", "verify-admission": "View admission evidence", "accept-agreement": "Accept demo assignment"
};
const checks: Record<DemoTaskType, string> = {
  "watch-video": "Participant viewing acknowledgement", "read-content": "Reading acknowledgement", "complete-quiz": "Scored knowledge check", "practice-ai": "Practice-room rehearsal record",
  "submit-activity": "Submitted exercise", "record-enquiry": "Demo enquiry reference", "track-application": "Demo application reference", "verify-admission": "Eligible admission verification record", "accept-agreement": "Opportunity-specific acceptance record"
};
function task(type: DemoTaskType, title: string, instructions: string[], extra: Pick<DemoTask, "quizId" | "practiceId" | "admissionsRequired"> = {}): TaskContent {
  return { type, title, instructions, ...extra };
}
function mission(id: string, title: string, description: string, category: DemoMissionCategory, minutes: number, required: boolean, prerequisites: string[], resourceIds: string[], completionCriteria: string, content: TaskContent[]): DemoMission {
  const levelId = ({ l1: "level-1", l2: "level-2", l3: "level-3" } as const)[id.slice(0, 2) as "l1" | "l2" | "l3"];
  const tasks = content.map((item, index) => ({ ...item, id: `${id}-t${index + 1}`, missionId: id, primaryAction: actions[item.type] }));
  return { id, levelId, title, description, category, minutes, required, prerequisites, resourceIds, completionCriteria, tasks,
    instructions: tasks.flatMap(item => item.instructions), verificationMethod: [...new Set(tasks.map(item => checks[item.type]))].join(" · "), primaryAction: tasks[0].primaryAction };
}
function admissionMission(id: string, title: string, school: string, threshold: number, prerequisites: string[]) {
  const count = `${threshold} eligible verified ${threshold === 1 ? "admission" : "admissions"}`;
  return mission(id, title, `Use verified ${school} records to reach this career milestone.`, "Admissions", 3, true, prerequisites,
    ["application-path", "earnings-guide"], `The admission register contains at least ${count} attributed to Rahul’s ${school} assignment across his journey.`, [
      task("verify-admission", `Review the ${school} admission register`, [
        `Open Admission Tracker and inspect the application references attributed to ${school}.`,
        `Find ${count}. Pending reviews remain in the separate estimate until a reviewer confirms eligibility.`
      ], { admissionsRequired: threshold })
    ]);
}

export const missions: DemoMission[] = [
  mission("l1-m01", "Watch NICEJOBS introduction", "See how the demo follows one learner from interest to verified admission.", "Orientation", 3, true, [], ["journey-guide"], "Watch the welcome walkthrough and acknowledge the introduction.", [
    task("watch-video", "Watch Rahul’s welcome walkthrough", ["Play the short captioned walkthrough. Watch for the difference between a task you complete yourself and an admission that needs review.", "When the walkthrough ends, acknowledge that you have seen how to find the next mission."])
  ]),
  mission("l1-m02", "Complete participant profile", "Prepare Rahul’s working profile for learner follow-ups.", "Orientation", 4, true, ["l1-m01"], ["participant-profile"], "A profile exercise records Rahul’s education, location or available working time.", [
    task("submit-activity", "Write Rahul’s availability note", ["Use the fictional participant planning card to describe Rahul’s study schedule.", "Include one practical time when a counsellor can ask him to follow up on a learner’s request."])
  ]),
  mission("l1-m03", "Set monthly earning target", "Choose a personal target for the current month and plan a weekly action to support it.", "Orientation", 3, true, ["l1-m02"], ["participant-profile", "earnings-guide"], "Save the current month’s target with a practical planning step.", [
    task("submit-activity", "Make a monthly work plan", ["Confirm the target shown for this month or enter a new amount in whole rupees.", "Save it with one weekly action Rahul can control, such as following up on counselling requests on Thursday evenings."])
  ]),
  mission("l1-m04", "Understand the earning model", "Trace one pending application and one verified admission through the ledger.", "Learning", 5, true, ["l1-m03"], ["earnings-guide", "application-path"], "Acknowledge the difference between a pending estimate and an eligible verified earning.", [
    task("read-content", "Read the verified earnings example", ["Open the monthly ledger guide. Compare Rahul’s target, his verified earnings and the estimate attached to a pending application.", "Check the cumulative tiers in My Earnings. The monthly count can reset while completed training stays on the journey."])
  ]),
  mission("l1-m05", "Complete orientation assessment", "Check which event moves Rahul’s verified earnings forward.", "Readiness", 3, true, ["l1-m01", "l1-m02", "l1-m03", "l1-m04"], ["journey-guide", "earnings-guide"], "Answer the orientation question correctly after completing the four orientation missions.", [
    task("complete-quiz", "Take the orientation check", ["Read the three possible events. Choose the event that belongs in Rahul’s verified ledger."], { quizId: "orientation-check" })
  ]),
  mission("l2-m01", "Understand AIRA Startup Skool", "Learn what an Academic Advisor does before approaching a prospective learner.", "Learning", 5, true, ["l1-m05"], ["aira-brief"], "Read the opportunity brief and identify who handles questions about official terms.", [
    task("read-content", "Read the advisor role brief", ["Review Rahul’s responsibilities for first conversations, recording interest and counselling handoffs.", "Identify the program team as the source for current fees, dates and admissions criteria."])
  ]),
  mission("l2-m02", "Learn the PBA program", "Prepare a short introduction that starts with the learner’s goal.", "Learning", 8, true, ["l2-m01"], ["pba-conversation", "aira-brief"], "Read the PBA case and submit a two-sentence introduction for Meera.", [
    task("read-content", "Read Meera’s PBA enquiry", ["Read the PBA conversation notes. Pick the question about study time that Rahul should take to counselling."]),
    task("submit-activity", "Prepare a PBA introduction", ["Write a two-sentence opening for Meera. Ask about her idea and invite her to compare it with the current program information."])
  ]),
  mission("l2-m03", "Complete Academic Advisor training", "Practise handling a real information gap in a learner conversation.", "Readiness", 9, true, ["l2-m02"], ["aira-brief", "communications"], "Finish the training reading and answer the advisor knowledge check correctly.", [
    task("read-content", "Review the advisor handoff example", ["Trace Meera’s question about evening study from the first message to a scheduled counsellor conversation.", "Check which details belong in the enquiry card and which require current information from AIRA."]),
    task("complete-quiz", "Check advisor readiness", ["Choose the best response to a fee question that the brief does not answer."], { quizId: "advisor-check" })
  ]),
  mission("l2-m04", "Practise learner conversations", "Rehearse a PBA conversation using the written or spoken prompts.", "Practice", 7, false, ["l2-m02"], ["pba-conversation", "communications"], "Complete the three-turn fictional learner rehearsal and review its guidance.", [
    task("practice-ai", "Rehearse with Meera", ["Open the practice room and respond to Meera’s questions about her idea, time and next steps.", "Review the sample response and record one improvement for your next introduction."], { practiceId: "aira-learner" })
  ]),
  mission("l2-m05", "Understand approved communication guidelines", "Choose a respectful follow-up and recognise when a claim needs confirmation.", "Readiness", 5, true, ["l2-m03"], ["communications"], "Pass the consent and follow-up knowledge check.", [
    task("complete-quiz", "Check follow-up consent", ["Read the approved communication checklist. Choose the follow-up that honours Meera’s request for time."], { quizId: "communication-check" })
  ]),
  mission("l2-m06", "Accept opportunity assignment", "Review the terms of Rahul’s Academic Advisor demo assignment.", "Assignment", 4, true, ["l2-m03", "l2-m05"], ["assignment-brief", "aira-brief"], "Record one acceptance of the AIRA Academic Advisor demo assignment.", [
    task("accept-agreement", "Accept the AIRA assignment", ["Check the Academic Advisor role, permitted communications and independent admission review in the AIRA assignment brief.", "Accept the assignment to activate Rahul’s AIRA opportunity."])
  ]),
  mission("l2-m07", "Identify interested learners", "Recognise genuine interest and permission to follow up.", "Outreach", 5, false, ["l2-m06"], ["enquiry-card", "pba-conversation"], "Submit one permission-based next step for the fictional prospective learner.", [
    task("submit-activity", "Identify a permission-based next step", ["Meera requested a program overview; a second learner has only seen a group announcement.", "Describe which learner Rahul should follow up with, the request he received and what permission he still needs."])
  ]),
  mission("l2-m08", "Record enquiries", "Create a traceable enquiry for a learner who asked about PBA.", "Outreach", 4, false, ["l2-m06"], ["enquiry-card"], "A fictional AIRA enquiry is recorded once against the opportunity.", [
    task("record-enquiry", "Record an AIRA enquiry", ["Use a fictional learner from the demo register. Check for an existing enquiry before creating a reference.", "Record the learner’s PBA question and agreed contact window in the AIRA pipeline."])
  ]),
  mission("l2-m09", "Support counselling coordination", "Turn a learner request into a concise counsellor handoff.", "Outreach", 5, false, ["l2-m08"], ["counselling-card", "communications"], "Submit a handoff with the question, consent and an agreed follow-up window.", [
    task("submit-activity", "Write a PBA counselling handoff", ["Meera wants to compare evening study with her existing commitments. She agreed to a Saturday call.", "Write a short handoff with that question, the opportunity name and the agreed time. Leave credentials and private documents out of the note."])
  ]),
  mission("l2-m10", "Track applications", "Link an application to the AIRA enquiry that prompted it.", "Admissions", 4, false, ["l2-m08"], ["application-path"], "The demo AIRA application is linked to a distinct enquiry and enters review.", [
    task("track-application", "Track an AIRA application", ["Open the AIRA enquiry in the tracker. Match the fictional learner and opportunity to the application reference.", "Record its submission for review. The admissions milestone will update after independent verification."])
  ]),
  admissionMission("l2-m11", "Achieve 1 verified admission", "AIRA Startup Skool", 1, ["l2-m06"]),
  admissionMission("l2-m12", "Achieve 2 verified admissions", "AIRA Startup Skool", 2, ["l2-m11"]),
  admissionMission("l2-m13", "Achieve 3 verified admissions", "AIRA Startup Skool", 3, ["l2-m12"]),
  mission("l3-m01", "Introduction to Nidus Academy", "Explore the second opportunity while Rahul’s AIRA work stays available.", "Learning", 5, true, ["l2-m13"], ["nidus-brief"], "Read the Defence Career Mentor brief and identify the academy counselling contact function.", [
    task("read-content", "Meet the Defence Career Mentor role", ["Read how the mentor supports candidates and families seeking preparation information.", "Identify which questions belong with the academy counsellor and which require an official entry notice."])
  ]),
  mission("l3-m02", "Understand defence career opportunities", "Separate a candidate’s career questions from the academy preparation enquiry.", "Learning", 6, true, ["l3-m01"], ["nidus-brief", "family-conversation"], "Submit a candidate discovery question and an appropriate source to consult.", [
    task("submit-activity", "Prepare Dev’s discovery question", ["Dev is comparing preparation pathways. Ask one question about his goals and name the source you would use to confirm entry criteria."])
  ]),
  mission("l3-m03", "Learn the approved program information", "Identify the program details that need a current academy source.", "Learning", 6, true, ["l3-m02"], ["nidus-brief", "communications"], "Review the academy briefing and approved information checklist.", [
    task("read-content", "Check the Nidus program brief", ["List the preparation, schedule and eligibility questions a family might ask.", "Use the academy briefing to distinguish what a mentor may explain from what needs confirmation by the academy."])
  ]),
  mission("l3-m04", "Complete Defence Career Mentor training", "Prepare a balanced response for a student and parent who have different priorities.", "Readiness", 9, true, ["l3-m03"], ["family-conversation", "nidus-brief"], "Read the case and submit a response addressing the student and the parent.", [
    task("read-content", "Read the family case", ["Read Dev’s preparation question alongside his parent’s question about selection. Identify the distinction each person needs clarified."]),
    task("submit-activity", "Write a family follow-up", ["Draft a response that acknowledges both questions and offers an academy counselling appointment with permission."])
  ]),
  mission("l3-m05", "Practice student and parent conversations", "Practise answering questions from a student and their parent.", "Practice", 7, false, ["l3-m03"], ["family-conversation", "communications"], "Complete the family rehearsal and review guidance on the selection question.", [
    task("practice-ai", "Practise with Dev and his parent", ["Answer each family question in the practice room. Keep preparation guidance distinct from official selection.", "Review how you invited both people to choose a next step."], { practiceId: "nidus-family" })
  ]),
  mission("l3-m06", "Pass the readiness assessment", "Show that Rahul can handle a question about academy preparation accurately.", "Readiness", 4, true, ["l3-m04"], ["nidus-brief", "family-conversation"], "Answer the mentor readiness question correctly.", [
    task("complete-quiz", "Take the mentor readiness check", ["Choose the response that describes the academy’s role accurately and points the parent to current information."], { quizId: "mentor-check" })
  ]),
  mission("l3-m07", "Accept the opportunity assignment", "Review and accept the Nidus-specific demo assignment alongside AIRA.", "Assignment", 4, true, ["l3-m04", "l3-m06"], ["assignment-brief", "nidus-brief"], "One acceptance is recorded for the Nidus Defence Career Mentor assignment.", [
    task("accept-agreement", "Accept the Nidus assignment", ["Check the Nidus responsibilities and review how verified admissions join the shared monthly tier.", "Accept this assignment to work on both opportunities."])
  ]),
  mission("l3-m08", "Identify interested candidates", "Recognise a candidate’s own request for guidance.", "Outreach", 5, false, ["l3-m07"], ["family-conversation", "enquiry-card"], "Record a permission-based next step for the candidate example.", [
    task("submit-activity", "Prepare a Nidus follow-up", ["Dev asked to learn about preparation; his friend has not requested contact.", "Write a next step for Dev that asks about his preferences and respects his friend’s privacy."])
  ]),
  mission("l3-m09", "Record enquiries", "Keep the academy enquiry in its own opportunity pipeline.", "Outreach", 4, false, ["l3-m07"], ["enquiry-card", "nidus-brief"], "One fictional candidate enquiry is recorded under Nidus Academy.", [
    task("record-enquiry", "Record a Nidus candidate enquiry", ["Check for the candidate in the Nidus register first. Record their preparation question and their agreed counselling window."])
  ]),
  mission("l3-m10", "Coordinate counselling", "Hand the candidate’s questions to the academy counsellor.", "Outreach", 4, false, ["l3-m09"], ["counselling-card", "family-conversation"], "Submit a handoff summarising the candidate’s question, parent’s question and agreed follow-up.", [
    task("submit-activity", "Prepare the academy handoff", ["Use the Nidus enquiry reference and note Dev’s question about his study hours.", "Include his parent’s question about the selection process and the agreed time for a conversation with the academy."])
  ]),
  mission("l3-m11", "Track applications", "Follow a Nidus application from enquiry to review.", "Admissions", 4, false, ["l3-m09"], ["application-path"], "An application reference links the candidate’s Nidus enquiry to its review record.", [
    task("track-application", "Track a Nidus application", ["Match the fictional candidate and Nidus opportunity to the application reference. Open its review status in Admission Tracker.", "Retain the original reference when following up on a pending review."])
  ]),
  admissionMission("l3-m12", "Complete verified admissions", "Nidus Academy", 1, ["l3-m07"])
];

export const tasks = missions.flatMap(item => item.tasks);
export const trainingModules = missions.filter(item => ["Orientation", "Learning", "Readiness"].includes(item.category)).map(item => ({
  id: `module-${item.id}`, levelId: item.levelId, missionId: item.id, title: item.title, description: item.description,
  minutes: item.minutes, resourceIds: item.resourceIds, taskIds: item.tasks.map(activity => activity.id)
}));
