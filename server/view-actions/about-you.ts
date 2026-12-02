"use server";
import type * as Controller from "@server/controllers/forms/about-you";
import { submitForm } from "./submit-form";
export type { AboutYouActionState } from "@server/controllers/forms/about-you";

export async function saveAboutYou(...args: Parameters<typeof Controller.saveAboutYou>): ReturnType<typeof Controller.saveAboutYou> {
  return submitForm("about-you/save-about-you", args[1]);
}
