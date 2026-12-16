export const participantStatuses = ["ENQUIRY", "CONTACTED", "INTERESTED", "APPLIED", "ENROLLED", "NOT_PROCEEDING"] as const;
export type ParticipantStatus = typeof participantStatuses[number];
export const participantStatusLabels: Record<ParticipantStatus, string> = {
  ENQUIRY: "New enquiry", CONTACTED: "Contacted", INTERESTED: "Interested",
  APPLIED: "Applied", ENROLLED: "Enrolled", NOT_PROCEEDING: "Not proceeding",
};
export const participantStatusOptions = participantStatuses.map(value => ({ value, label: participantStatusLabels[value] }));
