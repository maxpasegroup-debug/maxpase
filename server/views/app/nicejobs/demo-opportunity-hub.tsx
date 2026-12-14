import { BookOpen, BriefcaseBusiness, FolderOpen, GraduationCap, Users } from "lucide-react";
import cards from "@client/app/app/nicejobs/explore-opportunities.module.css";
import { browseContext, ExploreHeading, OpportunitySearch, opportunityHref, RoleListing } from "./opportunity-browse";
import { opportunities, resources } from "@demo/catalog";
import { derive } from "@demo/engine";
import { incentivePolicy } from "@demo/policy";
import { DiscoveryFilters, DiscoveryPage } from "./discovery-layout";
import { SearchGroup, SearchPage } from "./participant-search";
import { NativeDisclosure } from "@client/components/ui/native-disclosure";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Link } from "@client/components/ui/navigation";
import { Disclosure } from "@client/components/ui/disclosure";
import { ResourceShare } from "@client/app/app/nicejobs/resource-share";
import { PbaDemoShare } from "./pba-demo";
import type { DemoViewProps } from "./demo-finance";
import ui from "@client/app/app/nicejobs/overview.module.css";

export function DemoAssignments({ state, base }: DemoViewProps) {
  const assigned = opportunities.filter(role => state.assignments.some(a => a.opportunityId === role.id));
  return <DiscoveryPage title="My assignments" context="Roles you have accepted in this demo.">
    <section className={ui.card}>
      {assigned.length ? <ul>{assigned.map(role => <li key={role.id}>
        <Link href={opportunityHref(base, "opportunity-agreement", { level: role.levelId })}>{role.role} · {role.title}</Link>
      </li>)}</ul> : <p>You have no accepted assignments yet.</p>}
      <Link href={opportunityHref(base, "opportunities")}>Explore opportunities</Link>
    </section>
  </DiscoveryPage>;
}

export function DemoOpportunities({state,base,query}:DemoViewProps) {
  const data = derive(state);
  const { search = "" } = browseContext(query);
  const matches = opportunities.filter(role => role.role.toLowerCase().includes(search.toLowerCase()));
  return <section className={cards.explore}><ExploreHeading/><OpportunitySearch base={base} search={search}/>
    <section aria-labelledby="demo-roles"><div className={cards.sectionHeading}><h2 id="demo-roles">{search ? "Matching roles" : "Published roles"}</h2><span>{matches.length}</span></div>
    {matches.length === 0 && <p>No roles match this title. Try another search or clear the filter.</p>}
    <div className={cards.list}>{matches.map(o => {
      const level = data.levels.find(l => l.id === o.levelId)!;
      const accepted = state.assignments.find(a => a.opportunityId === o.id);
      const details = { level: o.levelId, ...(search ? { search } : {}) };
      return <RoleListing key={o.id} title={o.role} brand={o.title} summary={level.about} icon={o.id === "aira" ? GraduationCap : Users}
        status={"Level " + level.number + " · " + level.status} available={level.status !== "Locked"}
        detailsHref={opportunityHref(base, "opportunity-details", details)}
        trainingHref={accepted ? opportunityHref(base, "level-details", {level:o.levelId}) + "#level-small-jobs" : undefined}
        facts={<><div><dt>Assignment</dt><dd>{accepted ? "Accepted" : "Review the level’s readiness missions before accepting the assignment."}</dd></div>
          <div><dt>Incentives</dt><dd>{incentivePolicy.name}</dd></div></>}>
        <Disclosure title={`More about ${o.role}`}><div className={ui.actions}>
          <Link href={opportunityHref(base, "opportunity-agreement", details)}>Review agreement</Link>
          <Link href={base+"?view=training-resources&topic="+o.id}>Training guides</Link>
          {accepted && <Link href={base+"?view=admission-tracker&opportunity="+o.id}>Open admission tracker</Link>}
          <Link href={base+"?view=share-resources&opportunity="+o.id}>Share resources</Link>
        </div></Disclosure>
      </RoleListing>;
    })}</div></section></section>;
}

const categories=["Program brief","FAQ","Message template","Training"];
const learnerMaterials=opportunities.flatMap(o=>{
  const aira=o.id==="aira";
  return [
    {id:o.id+"-brief",category:categories[0],opportunity:o.id,title:o.title+" introduction",body:aira?"AIRA Startup Skool introduces learners to startup thinking through the PBA program. Ask a program counsellor for the current schedule, fee and eligibility.":"Nidus Academy helps learners explore defence preparation pathways. An academy counsellor can explain current preparation options and official entry requirements."},
    {id:o.id+"-faq",category:categories[1],opportunity:o.id,title:o.title+" learner FAQ",body:aira?"How do I check the current fee and timetable? Request the latest program information from the AIRA counsellor. You can ask for details before deciding whether to apply.":"Does taking a preparation course guarantee selection? Selection follows the relevant authority’s process. Ask the academy for current course details and the applicable official notices."},
    {id:o.id+"-message",category:categories[2],opportunity:o.id,title:o.title+" introduction message",body:"You asked about "+o.title+". Would you like the program information or a call with a counsellor? Please let me know which you prefer and when you would like to be contacted."}
  ];
});
export function DemoShareResources({query,base}:DemoViewProps) {
  const str=(key:string)=>typeof query[key]==="string"?String(query[key]):"";
  const search=str("search").trim(),category=str("category"),opportunity=str("opportunity");
  const library=[...learnerMaterials,...resources.map(r=>({id:r.id,category:"Training",opportunity:r.topic,title:r.title,body:r.body.join("\n\n")}))];
  const matches=library.filter(r=>(!category||r.category===category)&&(!opportunity||r.opportunity===opportunity)&&(!search||(r.title+" "+r.body).toLowerCase().includes(search.toLowerCase())));
  return <DiscoveryPage title="Share & Resources" context="Practise sharing programme information using fictional demo materials.">
    <section className={ui.card}><h2>Resource library</h2>
    <DiscoveryFilters base={base} view="share-resources" label="Find a resource" search={search}
      key={JSON.stringify([search,category,opportunity])} clearHref={search || category || opportunity ? opportunityHref(base,"share-resources") : undefined}>
    <ChoiceField name="category" label="Category" defaultValue={category} options={[{value:"",label:"All categories"},...categories.map(value=>({value,label:value}))]}/>
      <ChoiceField name="opportunity" label="Opportunity" defaultValue={opportunity} options={[{value:"",label:"All opportunities"},...opportunities.map(o=>({value:o.id,label:o.title}))]}/>
    </DiscoveryFilters>
    {matches.length > 0 && <p>{matches.length} {matches.length === 1 ? "resource" : "resources"}</p>}
    {!matches.length && <p>No resources match these filters.</p>}</section>
    <div className={cards.list}>{matches.map(r=><article id={"material-"+r.id} className={ui.card} key={r.category + ":" + r.id}><p>{r.category}</p><h2>{r.title}</h2>
      {r.category==="Training"?<Link href={base+"?view=training-resources&resource="+r.id}>Open training</Link>:
        <NativeDisclosure title="Preview and share"><p>{r.body}</p><ResourceShare label="Share demo material" material={{title:r.title,text:r.body,url:null}}/></NativeDisclosure>}</article>)}</div>
    {(!opportunity || opportunity === "aira") && !category && !search && <PbaDemoShare/>}</DiscoveryPage>;
}

export function DemoSearch({state,base,query}:DemoViewProps) {
  const search = typeof query.search === "string" ? query.search.trim() : "";
  const term = search.toLowerCase();
  const available = new Set(derive(state).missions.filter(m => m.status !== "Locked").flatMap(m => m.resourceIds));
  return <SearchPage base={base} search={search}>{term.length > 0 && term.length <= 120 && <>
    <SearchGroup title="Opportunities" icon={BriefcaseBusiness} status="AVAILABLE" empty="No published opportunities match."
      rows={opportunities.filter(o => (o.role+" "+o.title).toLowerCase().includes(term)).map(o => ({id:o.id,title:o.role,description:o.title,
        href:opportunityHref(base,"opportunity-details",{level:o.levelId})}))}/>
    <SearchGroup title="My training" icon={BookOpen} status="AVAILABLE" empty="No assigned training matches."
      rows={resources.filter(r => available.has(r.id) && (r.title+" "+r.body.join(" ")).toLowerCase().includes(term)).map(r=>({id:r.id,title:r.title,
        href:opportunityHref(base,"training-resources",{topic:r.topic,resource:r.id})}))}/>
    <SearchGroup title="My resources" icon={FolderOpen} status="AVAILABLE" empty="No resources match."
      rows={learnerMaterials.filter(r => (r.title+" "+r.body).toLowerCase().includes(term)).map(r => ({id:r.id,title:r.title,description:r.category,
        href:opportunityHref(base,"share-resources",{opportunity:r.opportunity,category:r.category})+"#material-"+r.id}))}/>
  </>}</SearchPage>;
}
