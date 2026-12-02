import { describe, it, expect, vi } from "vitest";
import { onboardingService } from "@server/services/nicejobs/onboarding";

const check = onboardingService.internal.requireReadableResource;
const plan = {orientation:{modules:[{key:"basics",title:"Basics",order:1,lessons:[
  {key:"intro",title:"Introduction",order:1,type:"TEXT",text:"Program introduction",completion:"ACKNOWLEDGE"},
  {key:"extra",title:"Optional reading",order:2,type:"TEXT",text:"Additional context",completion:"ACKNOWLEDGE",required:false},
  {key:"film",title:"Training film",order:3,type:"VIDEO",reference:"film-file",completion:"ACKNOWLEDGE"},
]}]},ojt:null,readiness:null};
function enrollment(status="ORIENTATION") {
  return {id:"own",status,plan:{configuration:JSON.stringify(plan)}} as Parameters<typeof check>[1];
}
function database(firstStatus:string) {
  return {niceJobsTrainingReview:{findMany:vi.fn().mockResolvedValue([])},niceJobsTrainingProgress:{findMany:vi.fn().mockResolvedValue([
    {id:"intro",phase:"ORIENTATION",key:"intro",status:firstStatus,attempt:0},
    {id:"extra",phase:"ORIENTATION",key:"extra",status:"PENDING",attempt:0},
    {id:"film",phase:"ORIENTATION",key:"film",status:"PENDING",attempt:0},
  ])}} as unknown as Parameters<typeof check>[0];
}
describe("assigned lesson file access",()=>{
  it("requires the correct training phase and preceding mandatory activities at the file boundary",async()=>{
    await expect(check(database("PENDING"),enrollment(),"film-file")).rejects.toThrow("eligible training activity");
    await expect(check(database("COMPLETED"),enrollment("NOT_STARTED"),"film-file")).rejects.toThrow("eligible training activity");
    await expect(check(database("COMPLETED"),enrollment(),"another-file")).rejects.toThrow("eligible training activity");
  });
  it("opens the assigned recording when required prerequisites pass with optional reading still pending",async()=>{
    await expect(check(database("COMPLETED"),enrollment(),"film-file")).resolves.toBeUndefined();
  });
});
