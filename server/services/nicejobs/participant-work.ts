import type { Prisma } from "@prisma/client";
import { boundedRead } from "@server/services/domain/query-bounds";

export const workConditions = {
  blockers: {where:{status:"OPEN"},select:{id:true},take:1},
  prerequisites: {where:{prerequisite:{status:{not:"COMPLETED"}}},select:{id:true},take:1},
  project: {select:{status:true}}, goal:{select:{status:true}}, milestone:{select:{status:true}},
} satisfies Prisma.TaskInclude;

type Conditions = {
  status:string; startDate:Date|null; blockers:unknown[]; prerequisites:unknown[];
  project:{status:string}|null; goal:{status:string}|null; milestone:{status:string}|null;
};
export function workLockReason(task:Conditions, canPerform:boolean, now:Date) {
  if (task.status === "COMPLETED" || task.status === "CANCELLED") return "This task is closed.";
  if (task.status === "BACKLOG") return "Your manager has not released this task.";
  if (!canPerform) return "Your assignment has read-only access to this task.";
  if (task.status === "BLOCKED" || task.blockers.length) return "Resolve the open blocker before continuing.";
  if (task.prerequisites.length) return "Complete the prerequisite tasks first.";
  if (task.startDate && task.startDate > now) return "The scheduled start has not arrived.";
  if ([task.project,task.goal,task.milestone].some(parent => parent && ["COMPLETED","CANCELLED","ARCHIVED","ACHIEVED","MISSED"].includes(parent.status))) return "The linked project, goal or milestone is closed.";
  return null;
}

type WorkScope = { id:string; title:string; where:Prisma.TaskWhereInput; canPerform:boolean };
export async function readAssignedWork(db:Prisma.TransactionClient, scopes:WorkScope[], bounds:{start:Date;end:Date}, now:Date, guidance:boolean) {
  const where: Prisma.TaskWhereInput = {OR:scopes.map(scope=>scope.where)};
  const near = {gte:bounds.start,lt:bounds.end};
  const scopeById = new Map(scopes.map(scope=>[scope.id,scope]));
  const [rows,done,due] = scopes.length ? await Promise.all([
    boundedRead(take => db.task.findMany({
      where:guidance ? {AND:[where,{status:{in:["TODO","IN_PROGRESS"]}}]} : where,
      select:{id:true,isLevelTraining:true,niceJobsAssignmentId:true,title:true,description:true,status:true,startDate:true,dueDate:true,completionDate:true,...workConditions},
      orderBy:[{dueDate:"asc"},{id:"asc"}],take
    })),
    db.task.count({where:{AND:[where,{status:"COMPLETED",completionDate:near}]}}),
    db.task.count({where:{AND:[where,{status:{in:["BACKLOG","TODO","IN_PROGRESS","BLOCKED"]},dueDate:near}]}})
  ]) : [[],0,0] as const;
  const records = rows.flatMap(row=>{
    const scope = row.niceJobsAssignmentId && scopeById.get(row.niceJobsAssignmentId);
    if (!scope) return [];
    const lockReason=workLockReason(row,scope.canPerform,now);
    const urgency = row.dueDate && row.dueDate < now ? 0 : row.dueDate && row.dueDate < bounds.end ? 1 : 2;
    return [{id:row.id,isLevelTraining:row.isLevelTraining,title:row.title,description:row.description,status:row.status,dueDate:row.dueDate,completionDate:row.completionDate,
      opportunity:scope.title,workspaceId:scope.id,actionable:!lockReason,lockReason,priority:urgency*2+Number(row.status!=="IN_PROGRESS")}];
  });
  return {records,totals:scopes.length ? {completed:done,total:done+due} : null};
}
