"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { ResponseSkeleton } from "@client/components/ui/loading-skeleton";
import { Link } from "@client/components/ui/navigation";
import { useActionState } from "react";
import { niceJobsControlRecordHref } from "@client/lib/nicejobs-control-navigation";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
export function BossSia({ realm, base, companyId, divisionId, requestKey,training=false }: { realm: string; base: string; companyId: string; divisionId: string | null; requestKey: string;training?:boolean }) {
  const [state, action, pending] = useActionState<ApplicationActionState, FormData>(applicationAction, {});
  return <section className="nj-boss-assistance"><h2>TARA preparation</h2><Form action={action}>
    <HiddenField name="realm" value={realm} /><HiddenField name="operation" value="BOSS_SIA" />
    <HiddenField name="companyId" value={companyId} /><HiddenField name="divisionId" value={divisionId ?? ""} /><HiddenField name="idempotencyKey" value={requestKey} />{training && <HiddenField name="purpose" value="TRAINING"/>}
    <SubmitButton color="primary" className="button" pending={pending} pendingLabel="Preparing...">Prepare review plan</SubmitButton>
  </Form>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{pending ? <ResponseSkeleton label="Preparing..." /> : state.response && <div role="status">
    <p>Read-only preparation / {state.response.provider} / {state.response.calculatedAt}</p>
    <p>Run: {String(state.response.context.runId ?? "Unavailable")} / Audit: {String(state.response.context.auditId ?? "Unavailable")}</p>
    <ol>{state.response.actions.map((item, index) => <li key={index}>{item}</li>)}</ol>
    <ul>{state.response.signals.map(s => { const href = niceJobsControlRecordHref(base, s.href, companyId); return <li key={s.id}><strong>{s.title}</strong><p>{s.explanation}</p>{href ? <Link href={href}>{s.nextAction}</Link> : <p>{s.nextAction}</p>}</li>; })}</ul>
    {state.response.recommendations.map((r, index) => <article key={index}><h3>{r.observation}</h3><p>{r.recommendation}</p><p>Evidence: {r.evidence.join(" / ")}</p><p>{r.risk}</p></article>)}
    {state.response.limitations.map(item => <p key={item}>{item}</p>)}
  </div>}</section>;
}
