import { missions, opportunities } from "./catalog";

export function demoAgreementForTask(taskId: string) {
  const mission = missions.find(row => row.tasks.some(task => task.id === taskId && task.type === "accept-agreement"));
  const offer = mission && opportunities.find(item => item.levelId === mission.levelId);
  return offer && { version: offer.code + "-v1", terms: [...offer.assignmentTerms], opportunityId: offer.id };
}
