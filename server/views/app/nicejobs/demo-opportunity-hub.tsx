import { opportunities, resources } from "@demo/catalog";
import { derive } from "@demo/engine";
import { incentivePolicy } from "@demo/policy";
import { Form } from "@client/components/ui/form";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { LinkButton } from "@client/components/ui/link-button";
import { Link } from "@client/components/ui/navigation";
import { Button } from "@client/components/ui/primitives";
import { Disclosure } from "@client/components/ui/disclosure";
import { ResourceShare } from "@client/app/app/nicejobs/resource-share";
import { PbaDemoShare } from "./pba-demo";
import type { DemoViewProps } from "./demo-finance";
import ui from "@client/app/app/nicejobs/overview.module.css";

export function DemoOpportunities({state,base}:DemoViewProps) {
  const data=derive(state);
  return <section className={ui.page}><h1 className={ui.heading}>Opportunities</h1>
    {opportunities.map(o=>{
      const level=data.levels.find(l=>l.id===o.levelId)!;
      const accepted=state.assignments.find(a=>a.opportunityId===o.id);
      return <article key={o.id} className={ui.card}><p>{o.title} · Level {level.number} · {level.status}</p><h2>{o.role}</h2><p>{level.about}</p>
        <p>{accepted?"Assignment accepted":"Review the level’s readiness missions before accepting the assignment."}</p><p>{incentivePolicy.name}</p>
        <div className={ui.actions}>
          {accepted && <LinkButton color="primary" href={base+"?view=level-details&level="+o.levelId+"#level-small-jobs"}>Open training jobs</LinkButton>}
          <Link href={base+"?view=opportunity-details&level="+o.levelId}>View requirements</Link>
        </div>
        <Disclosure title={`More about ${o.role}`}><div className={ui.actions}>
          <Link href={base+"?view=opportunity-agreement&level="+o.levelId}>Review agreement</Link>
          <Link href={base+"?view=training-resources&topic="+o.id}>Training guides</Link>
          {accepted && <Link href={base+"?view=admission-tracker&opportunity="+o.id}>Open admission tracker</Link>}
          <Link href={base+"?view=share-resources&opportunity="+o.id}>Share resources</Link>
        </div></Disclosure>
      </article>;
    })}</section>;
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
  return <section className={ui.page}><header><h1 className={ui.heading}>Share &amp; Resources</h1><p>Practice with these fictional program materials. Live referral links require an authorized assignment.</p></header>
    <Form action={base} method="get" className="nj-filters"><HiddenField name="view" value="share-resources"/>
      <TextField type="search" name="search" label="Find resources" defaultValue={search} maxLength={120}/>
      <ChoiceField name="category" label="Category" defaultValue={category} options={[{value:"",label:"All categories"},...categories.map(value=>({value,label:value}))]}/>
      <ChoiceField name="opportunity" label="Opportunity" defaultValue={opportunity} options={[{value:"",label:"All opportunities"},...opportunities.map(o=>({value:o.id,label:o.title}))]}/>
      <Button type="submit">Search</Button>{(search || category || opportunity) && <Link href={base+"?view=share-resources"}>Clear filters</Link>}</Form>
    {matches.length > 0 && <p>{matches.length} {matches.length === 1 ? "resource" : "resources"}</p>}
    {matches.map(r=><article className={ui.card} key={r.category + ":" + r.id}><p>{r.category}</p><h2>{r.title}</h2>
      {r.category==="Training"?<Link href={base+"?view=training-resources&resource="+r.id}>Open training</Link>:
        <Disclosure title="Preview and share"><p>{r.body}</p><ResourceShare label="Share demo material" material={{title:r.title,text:r.body,url:null}}/></Disclosure>}</article>)}
    {!matches.length && <p>No resources match these filters.</p>}
    {(!opportunity || opportunity === "aira") && !category && !search && <PbaDemoShare/>}</section>;
}
