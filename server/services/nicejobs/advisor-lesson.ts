export type LessonResource = { title: string; kind: "text" | "link" | "file"; value: string };

export const practiceLimit = 4000;

export const submissionTypes = ["text", "image", "audio", "video", "document"] as const;
export type SubmissionType = typeof submissionTypes[number];
export const officeDocumentTypes = {
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
} as const;
export const submissionFormats = {
  text: { label: "Text", accept: "", mediaType: "TEXT", hint: "Written response" },
  image: { label: "Image", accept: ".jpg,.jpeg,.png,.webp", mediaType: "IMAGE", hint: "JPG, PNG or WebP" },
  audio: { label: "Audio", accept: ".mp3,.wav,.m4a", mediaType: "AUDIO", hint: "MP3, WAV or M4A" },
  video: { label: "Video", accept: ".mp4,.webm", mediaType: "VIDEO", hint: "MP4 or WebM" },
  document: { label: "Document", accept: [".pdf", ...Object.keys(officeDocumentTypes)].join(","),
    mediaType: "DOCUMENT", hint: "PDF, Word, Excel or PowerPoint" },
};
export type PracticeTask = { id: string; prompt: string; submissionTypes: SubmissionType[] };

export function orderedFormats(types: readonly string[]) {
  return submissionTypes.filter(type => types.includes(type));
}

export function formatLabels(types: SubmissionType[]) {
  return types.map(type => submissionFormats[type].label).join(" / ");
}

// The text representation remains readable for older lesson records and exports.
export function formatPracticeTasks(tasks: string[]) {
  const prompts = tasks.map(task => task.replace(/\r\n?/g, "\n").trim()).filter(Boolean);
  if (prompts.length < 2) return prompts[0] ?? "";
  return prompts.map((prompt, index) => `${index + 1}. ${prompt}`).join("\n\n");
}

export function practiceTasks(instructions: string) {
  // Only split our own numbering format. Older lessons can contain free-form paragraphs.
  const text = instructions.replace(/\r\n?/g, "\n");
  const parts = text.split(/\n\n(?=\d+\. )/).map(line => line.replace(/^\d+\. /, ""));
  return parts.length > 1 && formatPracticeTasks(parts) === text ? parts : [text];
}

export function legacyTasks(instructions: string): PracticeTask[] {
  if (!instructions.trim()) return [];
  const prompts = practiceTasks(instructions);
  return prompts.map((prompt, i) => ({ id: prompts.length === 1 ? "legacy" : `initial-${i + 1}`, prompt, submissionTypes: ["text"] }));
}

export const pbaPracticeLesson = {
  title: "Explain the PBA programme",
  instructions: "A fictional student asks, “Would PBA suit me, and what would I learn?” Write the reply you would give. Ask about one learning goal, explain what you can confirm, and identify one detail you would check.",
  resources: [
    { title: "Programme overview", kind: "text", value: "PBA is offered by AIRA Startup Skool. Start by asking what the learner wants to achieve. Use the current programme guide to match their goal to a documented learning outcome. Confirm fees, dates and entry requirements against the latest approved materials." },
    { title: "Advisor FAQ", kind: "text", value: "How do I check whether PBA fits my goals? Describe one goal and ask the advisor to show where the programme covers it.\n\nWhat if a detail is missing? Tell the learner which detail you will check with the programme team before you follow up." },
  ] satisfies LessonResource[],
};
