import { startPracticeUploadCleanup } from "@server/services/nicejobs/practice-upload-cleanup";
import { startJobMatching } from "@server/services/nicejobs/automatic-offers";
import { startRegistrationApprovals } from "@server/services/nicejobs/registration-approval";
import { startRegistrationMail } from "@server/services/nicejobs/registration-email";
import { createApp } from "./app";

const port = Number(process.env.API_PORT ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("API_PORT must be an integer between 1 and 65535");
}

const host = "127.0.0.1";
createApp().listen(port, host, error => {
  if (error) {
    console.error(`Could not start the Nice Jobs API on ${host}:${port}. ${error.message}`);
    process.exitCode = 1;
    return;
  }
  startRegistrationMail();
  startPracticeUploadCleanup();
  startRegistrationApprovals();
  startJobMatching();
  console.log(`Nice Jobs API listening at http://${host}:${port}`);
});
