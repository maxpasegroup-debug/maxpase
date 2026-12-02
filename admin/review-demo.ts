import {reviewAdmission,reviewWorkspace} from "./review-workspace";
import {DemoConflict} from "../server/services/demo/storage";

function run(args:string[]) {
  if (process.env.NODE_ENV && process.env.NODE_ENV !== "development") throw new Error("Demo review requires a development environment.");
  Object.assign(process.env,{NODE_ENV:"development",NICEJOBS_DEMO:"1"});
  const [operation,workspace,reference,version,...words]=args;
  if (operation === "list" && workspace && args.length === 2) return console.log(JSON.stringify(reviewWorkspace(workspace),null,2));
  if ((operation === "verify" || operation === "reverse") && workspace && reference && /^[1-9]\d*$/.test(version)
    && (operation === "reverse" || !words.length)) {
    reviewAdmission(workspace,Number(version),reference,operation,words.join(" "));
    console.log("Demo review saved. Refresh the participant workspace.");
    return;
  }
  throw new Error("Use list WORKSPACE, verify WORKSPACE ADMISSION REVISION, or reverse WORKSPACE ADMISSION REVISION REASON.");
}
try {run(process.argv.slice(2));} catch (error) {
  console.error(error instanceof DemoConflict ? "Workspace changed. List the current records and retry." : error instanceof Error ? error.message : "Demo review unavailable.");
  process.exitCode=1;
}
