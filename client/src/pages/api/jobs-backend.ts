import { startRegistrationMail } from "@server/services/nicejobs/registration-email";
import type { NextApiRequest, NextApiResponse } from "next";
import { createApp } from "@server/app";
const backend = createApp();
if (process.env.NODE_ENV === "development") {
  const runtime = globalThis as typeof globalThis & { registrationMailTimer?: ReturnType<typeof startRegistrationMail> };
  runtime.registrationMailTimer ??= startRegistrationMail();
}
export const config = {
  api: { bodyParser: false, externalResolver: true, responseLimit: false },
};
export default function handler(req: NextApiRequest, res: NextApiResponse) {
  backend(req, res);
}
