import { AdminNavLink } from "@client/app/app/nicejobs/admin-nav-link";
import { Button, Checkbox } from "@client/components/ui/primitives";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Link } from "@client/components/ui/navigation";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { Disclosure } from "@client/components/ui/disclosure";
import { RecordsTable } from "@client/components/ui/records-table";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { MonthlyActivityForm } from "@client/app/app/nicejobs/monthly-activity-form";
import { employeeService } from "@server/services/nicejobs/employee";
import { monthlyActivityPlans } from "@server/services/nicejobs/monthly-activity-plans";
import { followingCalendarMonth } from "@server/services/nicejobs/monthly-target-history";
import { AccessError } from "@server/services/authorization/engine";

type Query = Record<string, string | string[] | undefined>;
export async function MonthlyActivityPlansWorkspace({ userId, base, realm, query }: { userId: string; base: string; realm: string; query: Query }) {
  const value = (key: string) => typeof query[key] === "string" ? query[key] as string : undefined;
  const scope = { companyId: value("companyId"), divisionId: value("divisionId") };
  const view = "monthly-activity-plans", assignmentId = value("assignmentId"), month = value("month") ?? new Date().toISOString().slice(0,7);
  const href = (fields: Record<string, string | undefined>, destination = view) => {
    const path = new URL(niceJobsControlHref(base, destination, query), "https://nicejobs.local");
    for (const [key, val] of Object.entries(fields)) if (val) path.searchParams.set(key, val);
    return path.pathname + path.search;
  };
  const formScope = <><HiddenField name="view" value={view}/>{Object.entries(scope).map(([key, val]) => val && <HiddenField key={key} name={key} value={val}/>)}</>;
  if (!assignmentId) {
    const search = value("search");
    const people = await employeeService.workforce(userId, { ...scope, status: "ACTIVE", search, after: value("cursor") });
    return <section className="nj-workspace nj-admin-directory"><h1>Monthly activity plans</h1>
      <Form method="get" action={base} className="nj-filters">{formScope}<TextField name="search" defaultValue={search} label="Participant name" maxLength={120}/><Button type="submit" color="primary">Search</Button></Form>
      {people.records.length ? <ul className="nj-admin-rows">{people.records.map(row => <li key={row.id}><Link href={href({ assignmentId: row.id, month })}>{row.name} · {row.title}</Link></li>)}</ul> : <p>No matching active assignments.</p>}
      {people.nextCursor && <Link href={href({ search, cursor: people.nextCursor, month })}>Next page</Link>}</section>;
  }
  const selected = Array.isArray(query.templateId) ? query.templateId : value("templateId") ? [value("templateId")!] : [];
  const data = await monthlyActivityPlans.overview(userId, assignmentId, month, selected);
  if ((scope.divisionId && data.assignment.divisionId !== scope.divisionId) || (scope.companyId && scope.companyId !== data.assignment.companyId)) throw new AccessError("Plan scope unavailable");
  const common = { assignmentId, month };
  const templateFields = (row?: typeof data.choices[number]) => <>
    <TextField name="title" label="Activity title" defaultValue={row?.title} isRequired maxLength={200}/>
    <TextAreaField name="description" label="Instructions" defaultValue={row?.description ?? ""} maxLength={4000}/>
    <ChoiceField label="Frequency" name="frequency" defaultValue={row?.frequency ?? "DAILY"} options={[{value:"DAILY",label:"Daily"},{value:"WEEKLY",label:"Weekly"}]}/>
    <ChoiceField label="Weekly activity day" name="weekday" defaultValue={String(row?.weekday ?? 1)} options={["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((name,index) => ({value:String(index),label:name}))}/>
    <Checkbox name="evidenceRequired" value="on" defaultSelected={row?.evidenceRequired}>Require completion evidence</Checkbox></>;
  return <section className="nj-workspace"><AdminNavLink back href={href({ month })}>Back to monthly activity plans</AdminNavLink><h1>{data.assignment.name} · Monthly activity plan</h1><p>{data.assignment.title}</p>
    <Form method="get" action={base} className="nj-filters">{formScope}<HiddenField name="assignmentId" value={assignmentId}/><TextField label={"Calendar month (" + data.timezone + ")"} type="month" name="month" isRequired defaultValue={month}/><Button type="submit" color="primary">Open month</Button></Form>
    <h2>{month} · {data.status ? data.status.toLowerCase() : "Preview"}</h2>
    {!data.status && <Form method="get" action={base}>{formScope}<HiddenField name="assignmentId" value={assignmentId}/><HiddenField name="month" value={month}/>
      {data.choices.length ? <fieldset><legend>Activity templates · select up to six</legend>{data.choices.map(row => <Checkbox key={row.id} name="templateId" value={row.id} defaultSelected={selected.includes(row.id)}>{row.title} · {row.frequency.toLowerCase()}</Checkbox>)}</fieldset> : <p>Create a template to preview this month.</p>}
      {data.choices.length > 0 && <Button type="submit" color="primary">Preview schedule</Button>}</Form>}
    {data.schedule.length > 0 && <><RecordsTable label="Monthly activity schedule" className="nj-table" columns={["Due date (" + data.timezone + ")", "Activity", "Task status"]} rows={data.schedule.map((row, i) => ({
      key: String(i), cells: [row.date, row.title, row.task ? row.task.status.toLowerCase().replaceAll("_"," ") : row.expired ? "Date passed" : "To generate"] }))}/>
      {data.status !== "CLOSED" && data.schedule.some(row => !row.task && !row.expired) && <MonthlyActivityForm realm={realm} command={{ ...common, operation: "GENERATE", templateIds: data.items.map(row => row.id), preview: data.preview }} label="Generate scheduled tasks"/>}</>}
    {data.status && <><p>{data.schedule.filter(row => row.task?.status === "COMPLETED").length} completed of {data.schedule.filter(row => row.task).length} assigned tasks{data.reportDays !== null && " · " + data.reportDays + " days reported"}</p>
      <Link href={href({ assignmentId }, "worker-detail")}>Review daily reports and goals</Link></>}
    {data.canClose && <MonthlyActivityForm realm={realm} command={{ ...common, operation: "CLOSE" }} label="Close month"><TextAreaField name="reason" label="Month-end review" isRequired minLength={3} maxLength={800}/></MonthlyActivityForm>}
    {data.status === "CLOSED" && <><p>Closed {data.closedAt?.toISOString().slice(0,10)} · {data.note}</p>
      {data.canRollover && <MonthlyActivityForm realm={realm} command={{ ...common, operation: "ROLLOVER" }} label="Carry templates into next month"/>}<Link href={href({ assignmentId, month: followingCalendarMonth(month) })}>Open next month</Link></>}
    <Disclosure title="Manage reusable templates"><MonthlyActivityForm realm={realm} command={{ ...common, operation: "TEMPLATE" }} label="Create activity template">{templateFields()}</MonthlyActivityForm>
      {data.choices.map(row => <Disclosure key={row.id} title={"Edit " + row.title}><MonthlyActivityForm realm={realm} command={{ ...common, operation: "TEMPLATE", templateId: row.id, revision: row.revision }} label="Update activity template">{templateFields(row)}</MonthlyActivityForm></Disclosure>)}</Disclosure>
    {data.history.length > 0 && <><h2>Plan history</h2><ul>{data.history.map(row => <li key={row.month}><Link href={href({ assignmentId, month: row.month })}>{row.month} · {row.status.toLowerCase()}</Link></li>)}</ul></>}
  </section>;
}
