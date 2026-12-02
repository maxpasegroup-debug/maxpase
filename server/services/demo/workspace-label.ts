import { createHash } from "node:crypto";

export function demoWorkspaceLabel(token:string) {
  return createHash("sha256").update("nicejobs-local-review/"+token).digest("hex").slice(0,16);
}
