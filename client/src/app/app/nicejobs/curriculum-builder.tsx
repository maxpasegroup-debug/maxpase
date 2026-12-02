"use client";
import { Anchor } from "@client/components/ui/navigation";
import { Feedback } from "@client/components/ui/feedback";
import { Button, Checkbox } from "@client/components/ui/primitives";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { Disclosure } from "@client/components/ui/disclosure";
import { useViewMotion } from "@client/components/ui/view-motion";
import { useState, type ReactNode } from "react";
import { Eye, Pencil, ChevronLeft, ChevronRight } from "lucide-react";
import { curriculumIssues, curriculumSchedule, type CurriculumOjt } from "@server/services/nicejobs/curriculum";
import type { z } from "zod";
import type { quizConfiguration } from "@server/services/nicejobs/onboarding-input";
import { isTimezone } from "@client/lib/timezone";
import { firstCycleProgress } from "@server/services/nicejobs/first-cycle";

type Quiz = z.infer<typeof quizConfiguration>;
type Activity = CurriculumOjt["stages"][number]["activities"][number];
const blankQuiz = (): Quiz => ({form:{fields:[],duplicatePolicy:"ACTIVE_PER_VERSION",withdrawalStates:[],rejectionCategories:[]},assessment:{questions:[],passMark:100},maxAttempts:3});
export function CurriculumBuilder({value,update,resources,reviewer,renderQuiz}:{value:CurriculumOjt;update:(value:CurriculumOjt)=>void;resources:{id:string;name:string;type:string}[];reviewer:string;renderQuiz:(q:Quiz,update:(q:Quiz)=>void)=>ReactNode}) {
  const [stageIndex,setStage]=useState(0),[selectedDay,setDay]=useState(1),[preview,setPreview]=useState(false),[startDate,setStartDate]=useState("");
  const issues=curriculumIssues(value),stage=value.stages[stageIndex],activity=stage?.activities.find(a=>a.dayNumber===selectedDay),p=value.curriculum!;
  const dayPanel = useViewMotion<HTMLElement>([stageIndex, selectedDay, preview].join("/"));
  const firstCycle = firstCycleProgress(value);
  const patch=(changes:Partial<Activity>)=>update({...value,stages:value.stages.map((s,i)=>i===stageIndex?{...s,activities:s.activities.map(a=>a.key===activity?.key?{...a,...changes}:a)}:s)});
  const policy=(changes:Partial<typeof p>)=>update({...value,curriculum:{...p,...changes}});
  let dates:ReturnType<typeof curriculumSchedule>=[];
  if(startDate && p.timezone && isTimezone(p.timezone) && p.dayMode && (p.dayMode==="CALENDAR" || p.workingWeekdays.length)) {
    const anchor=new Date(startDate+"T00:00:00Z"),candidate=curriculumSchedule(value,anchor);
    const first=candidate.find(d=>d.date>=startDate);
    if(first)dates=curriculumSchedule(value,first.startsAt);
  }
  return <fieldset className="nj-curriculum"><legend>{value.durationDays}-day curriculum</legend>
    <div className="nj-curriculum-toolbar"><strong>{issues.length ? "Incomplete draft" : "Complete schedule / Awaiting job review"}</strong><Button type="button" className="button button-secondary" aria-pressed={preview} onClick={()=>setPreview(!preview)}>{preview?<Pencil size={16}/>:<Eye size={16}/>} {preview?"Edit day":"Participant preview"}</Button></div>
    <Feedback>First cycle: {firstCycle.drafted} of {firstCycle.required} days contain draft lesson, practice, outcome and evidence instructions. Each day and the full schedule still need authorized review before publication.</Feedback>
    <p>OJT reviewer: {reviewer}. <Anchor href="#programme-setup">Manager and reviewer assignments</Anchor></p>
    <div className="nj-curriculum-policy"><ChoiceField value={p.dayMode??""} label="Day counting" onValueChange={selectedValue => policy({dayMode:(selectedValue||null) as typeof p.dayMode,workingWeekdays:[]})}
      options={[{ value: "", label: "Choose calendar or working days" }, { value: "CALENDAR", label: "Calendar days" }, { value: "WORKING", label: "Working days" }]} />
      <TextField value={p.timezone??""} placeholder="Asia/Kolkata" maxLength={100} onChange={e=>policy({timezone:e.target.value||null})} label="Programme timezone" />
      {p.dayMode==="WORKING" && <fieldset><legend>Working weekdays</legend>{["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((name,i)=><Checkbox key={name} isSelected={p.workingWeekdays.includes(i)} onChange={e=>policy({workingWeekdays:e.target.checked?[...p.workingWeekdays,i].sort():p.workingWeekdays.filter(d=>d!==i)})}>{name}</Checkbox>)}</fieldset>}
      <ChoiceField value={p.pauseRule??""} label="Pause rule" onValueChange={selectedValue => policy({pauseRule:selectedValue?selectedValue as typeof p.pauseRule:null})}
      options={[{ value: "", label: "Choose rule" }, { value: "NOT_ALLOWED", label: "Fixed calendar / Pausing not permitted" }, { value: "HUMAN_REVIEW_FIXED_CALENDAR", label: "Independent human review / Calendar unchanged" }]} />
      <ChoiceField value={p.rescheduleRule??""} label="Rescheduling rule" onValueChange={selectedValue => policy({rescheduleRule:selectedValue?selectedValue as typeof p.rescheduleRule:null})}
      options={[{ value: "", label: "Choose rule" }, { value: "NOT_ALLOWED", label: "No deadline shifting" }, { value: "HUMAN_REVIEW_EXTENSION", label: "Independently approved deadline extensions" }]} />
    </div>
    <Disclosure title={<>Schedule validation: {issues.length} outstanding requirements</>}>{!issues.length?<p>All {value.durationDays} days are configured. Publication still requires authorized review and approval.</p>:<ul>{issues.map((issue,i)=><li key={i}>{issue}</li>)}</ul>}</Disclosure>
    <ChoiceField value={String(stageIndex)} label="Stage" onValueChange={selectedValue => {const index=Number(selectedValue);setStage(index);setDay(value.stages[index].activities[0]?.dayNumber??1);}}
      options={value.stages.map((s,i)=>({ value: String(i), label: `${s.title} / Days ${s.activities[0]?.dayNumber??"?"}-${s.activities.at(-1)?.dayNumber??"?"}` }))} />
    {stage && <><TextField maxLength={200} value={stage.title} onChange={e=>update({...value,stages:value.stages.map((s,i)=>i===stageIndex?{...s,title:e.target.value}:s)})} label="Stage outcome/name" />
      <nav className="nj-curriculum-days" aria-label="Training days">{stage.activities.map(a=><Button key={a.key} type="button" aria-pressed={a.dayNumber===selectedDay} onClick={()=>setDay(a.dayNumber!)}>Day {a.dayNumber}</Button>)}</nav></>}
    {activity && <section ref={dayPanel} className="nj-curriculum-day"><h3>Day {activity.dayNumber}{activity.milestone?" / Stage milestone":""}</h3>
      {preview ? <><h4>{activity.title||"Title not configured"}</h4><p>{activity.learningText||"Inline learning not configured"}</p>{activity.reference && <p>Learning file: {resources.find(r=>r.id===activity.reference)?.name??"Saved file unavailable in current picker"}</p>}<h4>Practice</h4><p>{activity.instruction||"Practical task not configured"}</p><p>Expected outcome: {activity.expectedOutcome||"Not configured"}</p><p>Evidence: {activity.evidenceRequirements||"Not configured"}</p><p>{activity.practiceMinutes?`${activity.practiceMinutes} minutes` : "Practice time not configured"} / {activity.maxAttempts} attempts / Human review required</p>{activity.quiz && <ol>{activity.quiz.form.fields.map(f=><li key={f.key}>{f.label}</li>)}</ol>}<TextField type="date" value={startDate} onChange={e=>setStartDate(e.target.value)} label="Preview start date" />{dates.find(d=>d.day===selectedDay) && <p>Scheduled date: {dates.find(d=>d.day===selectedDay)!.date} / {p.timezone}</p>}</> : <>
        <TextField maxLength={200} value={activity.title} onChange={e=>patch({title:e.target.value})} label="Day title" />
        <TextAreaField maxLength={4000} value={activity.learningText??""} onChange={e=>patch({learningText:e.target.value})} label="Learning content" />
        <ChoiceField value={activity.reference??""} label="Published learning file" onValueChange={selectedValue => patch({reference:selectedValue||null})}
      options={[{ value: "", label: "No linked file" }, ...(activity.reference && !resources.some(r=>r.id===activity.reference) ? [{ value: activity.reference, label: "Saved reference / Not in current library" }] : []), ...resources.map(r=>({ value: r.id, label: r.name }))]} />
        <TextAreaField maxLength={4000} value={activity.instruction} onChange={e=>patch({instruction:e.target.value})} label="Practical task" />
        <TextAreaField maxLength={2000} value={activity.expectedOutcome} onChange={e=>patch({expectedOutcome:e.target.value})} label="Expected outcome" />
        <TextAreaField maxLength={2000} value={activity.evidenceRequirements??""} onChange={e=>patch({evidenceRequirements:e.target.value})} label="Evidence requirements" />
        <ChoiceField value={activity.type} label="Activity" onValueChange={selectedValue => patch({type:selectedValue as Activity["type"]})}
      options={["PRACTICE","SUBMIT","ROLEPLAY","OBSERVE","COMPLETE_FORM"].map(t=>({ label: t }))} />
        <TextField type="number" min={1} max={120} value={activity.practiceMinutes??""} onChange={e=>patch({practiceMinutes:e.target.value?Number(e.target.value):null})} label="Practice minutes" />
        <TextField type="number" min={1} max={10} value={activity.maxAttempts} onChange={e=>patch({maxAttempts:Number(e.target.value)})} label="Maximum evidence attempts" />
        <Checkbox isSelected={!!activity.milestone} onChange={e=>patch({milestone:e.target.checked})}>Milestone practical assessment</Checkbox>
        <Checkbox isSelected={!!activity.quiz} onChange={e=>patch({quiz:e.target.checked?blankQuiz():null})}>Comprehension quiz plus reviewed practical evidence</Checkbox>
        {activity.quiz && renderQuiz(activity.quiz,q=>patch({quiz:q}))}
      </>}
      <div className="nj-curriculum-toolbar"><Button type="button" className="icon-button" title="Previous day" aria-label="Previous day" isDisabled={selectedDay===1} onClick={()=>{const n=selectedDay-1;setDay(n);setStage(value.stages.findIndex(s=>s.activities.some(a=>a.dayNumber===n)));}}><ChevronLeft size={20}/></Button><Button type="button" className="icon-button" title="Next day" aria-label="Next day" isDisabled={selectedDay===value.durationDays} onClick={()=>{const n=selectedDay+1;setDay(n);setStage(value.stages.findIndex(s=>s.activities.some(a=>a.dayNumber===n)));}}><ChevronRight size={20}/></Button></div>
    </section>}
    <TextAreaField maxLength={4000} value={value.assessment?.kind==="HUMAN"?value.assessment.criteria:""} onChange={e=>update({...value,assessment:e.target.value?{kind:"HUMAN",criteria:e.target.value,maxAttempts:3}:null})} label="Final practical assessment rubric" />
  </fieldset>;
}
