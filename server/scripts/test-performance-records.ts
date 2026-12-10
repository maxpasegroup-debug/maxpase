import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { createPerformanceService } from "@server/services/nicejobs/performance";

export async function checkPerformanceRecords(db:PrismaClient, companyId:string, divisionId:string, versionId:string) {
  const url = new URL(process.env.DATABASE_URL!);
  if (!["127.0.0.1","localhost"].includes(url.hostname) || !/^\/nicejobs_test_[0-9a-f]{32}$/.test(url.pathname))
    throw new Error("Performance tests require the disposable integration database");
  async function account(name:string, permissions:string[]) {
    const user = await db.user.create({data:{email:name+"@example.invalid",person:{create:{displayName:name}}}});
    const role = await db.role.create({data:{organizationId:divisionId,name,key:name,permissions:{create:permissions.map(key=>({permission:{connect:{key}}}))}}});
    await db.membership.create({data:{personId:user.personId!,organizationId:divisionId,roles:{create:{roleId:role.id}}}});
    return {id:user.id,personId:user.personId!,roleId:role.id};
  }
  const worker = await account("performance-worker",["nicejobs.workspace.self","nicejobs.performance.self.read","nicejobs.work.read","nicejobs.pip.self.read","nicejobs.pip.self.respond"]);
  const manager = await account("performance-manager",["nicejobs.workspace.read","person.read","nicejobs.performance.read","nicejobs.performance.generate","nicejobs.performance.framework.read",
    "task.read","nicejobs.performance.review","nicejobs.performance.private","nicejobs.pip.read","nicejobs.pip.manage","nicejobs.pip.review","nicejobs.pip.private"]);
  const at = (days:number)=>new Date(Date.now()+days*86_400_000);
  const start=at(-3), end=at(-1);
  const profile=await db.niceJobsWorkerProfile.create({data:{companyId,personId:worker.personId}});
  const assignment=await db.niceJobsAssignment.create({data:{versionId,divisionId,profileId:profile.id,
    status:"ACTIVE",lifecycle:"ACTIVE",startDate:at(-5),activatedAt:at(-5)}});
  const task=await db.task.create({data:{title:"Verify intake",organizationId:divisionId,assigneePersonId:worker.personId,niceJobsAssignmentId:assignment.id,
    status:"COMPLETED",createdAt:start,completionDate:at(-2)}});
  const metric={key:"JOBS",name:"Completed jobs",description:"Completed assignments",unit:"jobs",method:"COUNT",category:"COMPLETION",direction:"HIGHER",active:true,source:"TASK_COMPLETED",visibility:"WORKER",target:{min:2}};
  const framework=await db.niceJobsPerformanceFramework.create({data:{companyId,divisionId,jobVersionId:versionId,name:"Intake review"}});
  const effectiveAt=at(-5);
  const version=await db.niceJobsPerformanceVersion.create({data:{number:1,period:"CUSTOM",timezone:"UTC",effectiveAt,publishedAt:effectiveAt,status:"PUBLISHED",
    ownerUserId:manager.id,frameworkId:framework.id,definition:JSON.stringify({name:framework.name,divisionId,jobVersionId:versionId,period:"CUSTOM",timezone:"UTC",effectiveAt:effectiveAt.toISOString(),metrics:[metric]})}});
  const service=createPerformanceService(db);
  const save=(userId:string,operation:string,data:Record<string,unknown>)=>service.mutate(userId,{operation,confirmed:true,idempotencyKey:randomUUID(),...data});
  const {id:snapshotId}=await save(manager.id,"SNAPSHOT",{assignmentId:assignment.id,frameworkVersionId:version.id,from:start.toISOString(),until:end.toISOString()});
  const report=await service.detail(worker.id,snapshotId,false);
  const ref={type:"TASK",id:task.id};
  assert.equal(report.results[0].actual,1);assert.deepEqual(report.results[0].evidence,[ref]);
  assert.equal((await service.evidence(worker.id,snapshotId,ref,false)).type,"TASK");
  await assert.rejects(service.evidence(manager.id,snapshotId,{...ref,id:"outside-snapshot"},true),/unavailable/i);
  const feedback=await save(manager.id,"REVIEW",{snapshotId,feedback:"Review the intake",privateNote:"Independent review",released:true});
  await save(worker.id,"FEEDBACK_ACK",{reviewId:feedback.id});
  const visible=(await service.detail(worker.id,snapshotId,false)).reviews[0];
  assert.ok(visible.acknowledgedAt);assert.ok(!visible.privateNote);

  const due=at(2).toISOString(), reviewAt=at(3).toISOString();
  const {id:pipId}=await save(manager.id,"PIP_CREATE",{snapshotId,payload:{managerId:manager.personId,title:"Intake accuracy",reason:"Support requested",
    workerMessage:"Review intake quality",privateNote:"Manager context",startAt:end.toISOString(),reviewAt,requiredAck:true,
    objectives:[{key:"VERIFY",objective:"Verify next intake",baseline:"One job",expectedImprovement:"Two verified jobs",source:"TASK_COMPLETED",dueAt:due,reviewAt,status:"PENDING"}],
    supportActions:[{description:"Review the sample",reference:ref}]}});
  const readPlan=()=>service.pipDetail(manager.id,pipId,true);
  const change=async(operation:string,fields:Record<string,unknown>={})=>save(manager.id,operation,{pipId,revision:(await readPlan()).revision,...fields});
  await assert.rejects(service.pipDetail(worker.id,pipId,false),/unavailable/i);
  await change("PIP_ACTIVATE",{reason:"Ready"});await change("PIP_RELEASE",{reason:"Discussed with worker"});
  await save(worker.id,"PIP_ACK",{pipId});await save(worker.id,"PIP_RESPONSE",{pipId,comment:"Ready for review",evidence:[ref]});
  await change("PIP_REVIEW",{comment:"Evidence checked",progress:"MEETS_EXPECTATION",released:true,nextAction:"Continue practice",evidence:[ref],privateNote:"Reviewer detail"});
  await assert.rejects(save(manager.id,"PIP_CANCEL",{pipId,revision:0,reason:"Outdated form"}),/changed/i);
  await change("PIP_COMPLETE",{reason:"Reviewed",outcome:"Intake verified"});
  const released=await service.pipDetail(worker.id,pipId,false);
  assert.equal(released.status,"COMPLETED");assert.ok(released.acknowledgedAt);assert.equal(released.outcome,"Intake verified");
  assert.ok(!released.privateNote);assert.equal(released.reviews.filter(r=>r.kind==="REVIEW").length,1);assert.ok(released.reviews.every(r=>!r.privateNote && r.kind!=="CHANGE"));
  const workerRead=await db.permission.findUniqueOrThrow({where:{key:"nicejobs.work.read"}});
  await db.rolePermission.deleteMany({where:{roleId:worker.roleId,permissionId:workerRead.id}});
  assert.equal((await service.detail(worker.id,snapshotId,false)).results[0].actual,null);
  await assert.rejects(service.evidence(worker.id,snapshotId,ref,false),/unavailable/i);
  console.log("Verified worker and manager performance records, scoped evidence, released feedback, plan reviews, stale edits and source permission revocation.");
}
