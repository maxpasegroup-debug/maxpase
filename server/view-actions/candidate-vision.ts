"use server";
import type * as Controller from "@server/controllers/forms/candidate-vision";
import { submitForm } from "./submit-form";
export type { VisionState } from "@server/controllers/forms/candidate-vision";

export async function saveCandidateVision(...args: Parameters<typeof Controller.saveCandidateVision>): ReturnType<typeof Controller.saveCandidateVision> {
  return submitForm("candidate-vision/save-candidate-vision", args[1]);
}
