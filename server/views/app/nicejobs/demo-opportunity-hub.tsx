import { BookOpen, BriefcaseBusiness, FolderOpen } from "lucide-react";
import cards from "@client/app/app/nicejobs/explore-opportunities.module.css";
import { opportunityHref } from "./opportunity-browse";
import { opportunities, resources } from "@demo/catalog";
import { derive, unlockedDemoJobs } from "@demo/engine";
import { DiscoveryFilters, DiscoveryPage } from "./discovery-layout";
import { SearchGroup, SearchPage } from "./participant-search";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Link } from "@client/components/ui/navigation";
import { ResourceShare } from "@client/app/app/nicejobs/resource-share";
import { PbaDemoShare } from "./pba-demo";
import type { DemoViewProps } from "./demo-finance";
import ui from "@client/app/app/nicejobs/overview.module.css";

const categories=["Program brief","FAQ","Message template"];
const learnerMaterials=opportunities.flatMap(o=>{
  const aira=o.id==="aira";
  return [
    {id:o.id+"-brief",category:categories[0],opportunity:o.id,title:o.title+" introduction",body:aira?"AIRA Startup Skool introduces learners to startup thinking through the PBA program. Ask a program counsellor for the current schedule, fee and eligibility.":"Nidus Academy helps learners explore defence preparation pathways. An academy counsellor can explain current preparation options and official entry requirements."},
    {id:o.id+"-faq",category:categories[1],opportunity:o.id,title:o.title+" learner FAQ",body:aira?"How do I check the current fee and timetable? Request the latest program information from the AIRA counsellor. You can ask for details before deciding whether to apply.":"Does taking a preparation course guarantee selection? Selection follows the relevant authority’s process. Ask the academy for current course details and the applicable official notices."},
    {id:o.id+"-message",category:categories[2],opportunity:o.id,title:o.title+" introduction message",body:"You asked about "+o.title+". Would you like the program information or a call with a counsellor? Please let me know which you prefer and when you would like to be contacted."}
  ];
});
export function DemoShareResources({query,base,state}:DemoViewProps) {
  const str=(key:string)=>typeof query[key]==="string"?String(query[key]):"";
  const jobs = unlockedDemoJobs(state);
  const scoped = str("tool") === "share-resources";
  const selected = scoped ? jobs.find(job => job.code === str("job")) : undefined;
  const search=str("search").trim(),category=str("category"),opportunity=selected?.id ?? str("opportunity");
  if (scoped && !selected || !jobs.length) return <DiscoveryPage title="Marketing Kit" context="Unlock a job level to use its marketing materials.">
    <Link href={base+"?view=journey-map"}>Your Levels</Link></DiscoveryPage>;
  const fields: Record<string,string> = scoped ? { job:str("job"), tool:"share-resources" } : {};
  const matches=learnerMaterials.filter(r=>jobs.some(job => job.id === r.opportunity)&&(!category||r.category===category)&&(!opportunity||r.opportunity===opportunity)&&(!search||(r.title+" "+r.body).toLowerCase().includes(search.toLowerCase())));
  return <DiscoveryPage title="Marketing Kit" context={selected ? selected.role + " · Practise sharing these demo materials." : "Practise sharing programme information using fictional demo materials."}>
    <section className={ui.card}><h2>Resource library</h2>
    <DiscoveryFilters base={base} view={scoped ? "level-details" : "share-resources"} fields={fields} label="Find a resource" search={search}
      key={JSON.stringify([search,category,opportunity])} clearHref={search || category || !scoped && opportunity ? opportunityHref(base,scoped ? "level-details" : "share-resources", fields) : undefined}>
    <ChoiceField name="category" label="Category" defaultValue={category} options={[{value:"",label:"All categories"},...categories.map(value=>({value,label:value}))]}/>
      {!scoped && <ChoiceField name="opportunity" label="Opportunity" defaultValue={opportunity} options={[{value:"",label:"All opportunities"},...jobs.map(o=>({value:o.id,label:o.role}))]}/>}
    </DiscoveryFilters>
    {matches.length > 0 && <p>{matches.length} {matches.length === 1 ? "resource" : "resources"}</p>}
    {!matches.length && <p>No resources match these filters.</p>}</section>
    <div className={cards.list}>{matches.map(r=><article id={"material-"+r.id} className={ui.card} key={r.category + ":" + r.id}><p>{r.category}</p><h2>{r.title}</h2>
      <NativeDisclosure title="Preview and share"><p>{r.body}</p><ResourceShare label="Share demo material" material={{title:r.title,text:r.body,url:null}}/></NativeDisclosure></article>)}</div>
    {jobs.some(job => job.id === "aira") && (!opportunity || opportunity === "aira") && !category && !search && <PbaDemoShare/>}</DiscoveryPage>;
}

export function DemoSearch({state,base,query}:DemoViewProps) {
  const search = typeof query.search === "string" ? query.search.trim() : "";
  const term = search.toLowerCase();
  const jobs = unlockedDemoJobs(state);
  const available = derive(state).missions.filter(m => m.status !== "Locked");
  return <SearchPage base={base} search={search}>{term.length > 0 && term.length <= 120 && <>
    <SearchGroup title="Job levels" icon={BriefcaseBusiness} status="AVAILABLE" empty="No published opportunities match."
      rows={opportunities.filter(o => (o.role+" "+o.title).toLowerCase().includes(term)).map(o => ({id:o.id,title:o.role,description:o.title,
        href:opportunityHref(base,"level-details",{job:o.code})}))}/>
    <SearchGroup title="Job lessons and resources" icon={BookOpen} status="AVAILABLE" empty="No lessons or resources match."
      rows={jobs.flatMap(job => {
        const lessons = available.filter(row => row.levelId === job.levelId);
        const ids = new Set(lessons.flatMap(row => row.resourceIds));
        return [
          ...lessons.filter(row => row.title.toLowerCase().includes(term)).map(row => ({id:row.id,title:row.title,description:job.role,
            href:opportunityHref(base, "level-details", {job:job.code,mission:row.id})})),
          ...resources.filter(r => ids.has(r.id) && (r.title+" "+r.body.join(" ")).toLowerCase().includes(term)).map(r=>({
            id:job.code+"-"+r.id,title:r.title,description:job.role,href:opportunityHref(base, "level-details", {job:job.code,resource:r.id})})),
        ];
      })}/>
    <SearchGroup title="My resources" icon={FolderOpen} status="AVAILABLE" empty="No resources match."
      rows={learnerMaterials.filter(r => jobs.some(job => job.id === r.opportunity) && (r.title+" "+r.body).toLowerCase().includes(term)).map(r => ({id:r.id,title:r.title,description:r.category,
        href:opportunityHref(base,"level-details",{job:jobs.find(job=>job.id===r.opportunity)!.code,tool:"share-resources",category:r.category})+"#material-"+r.id}))}/>
  </>}</SearchPage>;
}
