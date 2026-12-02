import { type DatabaseSync } from "node:sqlite";
import { withDemoDb, changeDemoSession, DemoConflict } from "../server/services/demo/storage";
import { demoWorkspaceLabel } from "../server/services/demo/workspace-label";
import type { DemoState } from "../seed-data/nicejobs/engine";

function locate(db:DatabaseSync,label:string) {
  if (!/^[0-9a-f]{16}$/.test(label)) throw new Error("Use the workspace reference shown in Scenario controls.");
  const matches = [...db.prepare("SELECT id FROM sessions").iterate()].filter(row=>demoWorkspaceLabel(String(row.id)) === label);
  if (matches.length !== 1) throw new Error("Workspace unavailable. Check its reference in Scenario controls.");
  const id = String(matches[0].id);
  const row = db.prepare("SELECT revision,snapshot FROM sessions WHERE id=?").get(id)!;
  return {id,revision:Number(row.revision),state:JSON.parse(String(row.snapshot)) as DemoState};
}
export function reviewWorkspace(label:string) {
  return withDemoDb(db=>{
    const {revision,state} = locate(db,label);
    return {workspace:label,revision,scenario:state.scenarioId,month:state.month,admissions:state.admissions.map(a=>({
      reference:a.id,learner:a.learner,opportunity:a.opportunityId,status:a.reversal ? "reversed" : a.status,submittedAt:a.submittedAt,verifiedAt:a.verifiedAt
    }))};
  });
}
export function reviewAdmission(label:string, revision:number, admissionId:string, operation:"verify"|"reverse", reason?:string) {
  const session = withDemoDb(db => locate(db,label));
  if (revision !== session.revision) throw new DemoConflict("Workspace changed. List the current records before reviewing.");
  if (operation === "reverse" && (!reason || !reason.trim() || reason.length > 500))
    throw new Error("Enter a reversal reason of up to 500 characters.");
  changeDemoSession(session.id,revision,{command:operation==="verify"
    ? {type:"verify-admission",admissionId}
    : {type:"reverse-admission",admissionId,reason:reason!}});
}
