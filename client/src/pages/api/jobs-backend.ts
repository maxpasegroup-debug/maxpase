import type { NextApiRequest, NextApiResponse } from "next";
import { createApp } from "@server/app";
const backend = createApp();
export const config = {
  api: { bodyParser: false, externalResolver: true, responseLimit: false },
};
export default function handler(req: NextApiRequest, res: NextApiResponse) {
  backend(req, res);
}
