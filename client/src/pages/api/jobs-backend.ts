import { startPracticeUploadCleanup } from "@server/services/nicejobs/practice-upload-cleanup";
import { startRegistrationMail } from "@server/services/nicejobs/registration-email";
import type { NextApiRequest, NextApiResponse } from "next";
import { createApp } from "@server/app";
const backend = createApp();
if (process.env.NODE_ENV === "development") {
  const runtime = globalThis as typeof globalThis & { practiceUploadTimer?: ReturnType<typeof startPracticeUploadCleanup>; registrationMailTimer?: ReturnType<typeof startRegistrationMail> };
  runtime.practiceUploadTimer ??= startPracticeUploadCleanup();
  runtime.registrationMailTimer ??= startRegistrationMail();
}
export const config = {
  api: { bodyParser: false, externalResolver: true, responseLimit: false },
};
export default function handler(req: NextApiRequest, res: NextApiResponse) {
  backend(req, res);
}
