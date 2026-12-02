import type { Prisma } from "@prisma/client";
import { AccessError } from "@server/services/authorization/engine";
import type { employeeService } from "./employee";

type Employee = typeof employeeService.internal;
type Boundary = Awaited<ReturnType<Employee["boundary"]>>;

export async function ownLeadAssignment(db: Prisma.TransactionClient, employee: Employee, b: Boundary, assignmentId: string) {
  const assignment = await employee.own(db,b,assignmentId);
  await b.ctx.requireAccess("nicejobs.lead.self.read",{organizationId:assignment.divisionId});
  return assignment;
}

export async function workspaceAssignments(db: Prisma.TransactionClient, employee: Pick<Employee, "active" | "assignmentInclude">, b: Boundary, capability?: string) {
  const result: Awaited<ReturnType<Employee["own"]>>[] = [];
  let after:string|undefined;
  for (;;) {
    const rows=await db.niceJobsAssignment.findMany({where:{profile:{companyId:b.company.id,personId:b.personId},status:"ACTIVE",
      lifecycle:"ACTIVE",readinessReviewId:{not:null},onboardingId:{not:null},...(after?{id:{gt:after}}:{})},
      include:employee.assignmentInclude,orderBy:{id:"asc"},take:25});
    for(const row of rows) {
      try {
        await employee.active(db,b,row);
        await b.ctx.requireAccess("nicejobs.workspace.self",{organizationId:row.divisionId});
        if (capability) await b.ctx.requireAccess(capability,{organizationId:row.divisionId});
        result.push(row);
      } catch(error){if(!(error instanceof AccessError))throw error;}
    }
    if(rows.length<25)return result;
    after=rows[rows.length-1].id;
  }
}


export async function workspaceAssignmentChoices(db: Prisma.TransactionClient, employee: Employee, b: Boundary, capability?: string) {
  const rows = await workspaceAssignments(db,employee,b,capability);
  return rows.map(row => ({ id:row.id, title:row.version.title, versionId:row.versionId, divisionId:row.divisionId }));
}

export function leadAssignmentChoices(db: Prisma.TransactionClient, employee: Employee, b: Boundary) {
  return workspaceAssignmentChoices(db,employee,b,"nicejobs.lead.self.read");
}


export function ownLeadFilter(companyId:string, assignment:{id:string;divisionId:string;versionId:string}):Prisma.NiceJobsLeadWhereInput {
  return {
    companyId, divisionId:assignment.divisionId, currentWorkerAssignmentId:assignment.id,
    policy:{companyId,divisionId:assignment.divisionId,status:"ACTIVE",
      definition:{organizationId:assignment.divisionId,projectId:null,status:"ACTIVE"},eligibility:{some:{versionId:assignment.versionId}}}
  };
}
