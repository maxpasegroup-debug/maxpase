"use client";
import { SubmitButton } from "@client/components/ui/submit-button";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Form } from "@client/components/ui/form";
import { Feedback } from "@client/components/ui/feedback";
import { TextField, TextAreaField } from "@client/components/ui/form-fields";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Checkbox, Button } from "@client/components/ui/primitives";
import { startTransition, useActionState, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { applicationAction, type ApplicationActionState } from "@server/view-actions/ssr-function";
import { metricSource } from "@server/services/nicejobs/performance-input";
import type { z } from "zod";
import type { frameworkPayload, pipPayload } from "@server/services/nicejobs/performance-input";

type Choice = { id: string; name: string };
type Props = { realm: string; mode: "FRAMEWORK" | "PIP" | "PIP_REVIEW" | "PIP_RESPONSE"; command: Record<string, unknown>; initialFramework?: z.infer<typeof frameworkPayload>; initialPip?: z.infer<typeof pipPayload>; divisions?: Choice[]; jobs?: Choice[]; managers?: Choice[]; evidence?: (Choice & { type: string })[]; canPrivate?: boolean };
export function PerformanceEditor(props: Props) { return <Editor key={String(props.command.idempotencyKey)} {...props} />; }
function Editor({ realm, mode, command, initialFramework: framework, initialPip: pip, divisions = [], jobs = [], managers = [], evidence = [], canPrivate = false }: Props) {
  const router = useRouter();
  const [metrics, setMetrics] = useState(() => framework?.metrics.map((_, i) => i) ?? [0]);
  const [objectives, setObjectives] = useState(() => pip?.objectives.map((_, i) => i) ?? [0]);
  const [supports, setSupports] = useState(() => pip?.supportActions.map((_, i) => i) ?? []);
  const next = useRef({ metric: framework?.metrics.length ?? 1, objective: pip?.objectives.length ?? 1, support: pip?.supportActions.length ?? 0 });
  const [state, action, pending] = useActionState(async (s: ApplicationActionState, f: FormData) => {
    const str = (key: string) => String(f.get(key) ?? ""), utc = (key: string) => new Date(str(key) + "Z").toISOString();
    const refs = (key: string) => f.getAll(key).map(v => {
      const ref = String(v), separator = ref.indexOf(":");
      return { type:ref.slice(0,separator), id:ref.slice(separator+1) };
    });
    let data: Record<string, unknown> = { ...command, confirmed: f.get("confirmed") === "on" };
    try {
      if (mode === "FRAMEWORK") {
        const configured = metrics.map(i => {
          const get = (key: string) => str(`metric.${i}.${key}`);
          const target = Object.fromEntries(["min", "max", "attentionMin", "attentionMax"].flatMap(k => get(k) !== "" ? [[k, Number(get(k))]] : []));
          return { key: get("key"), name: get("name"), description: get("description"), unit: get("unit"), category: get("category"), direction: get("direction"), source: get("source"), method: get("method"), visibility: get("visibility"), active: f.get(`metric.${i}.active`) === "on", ...(Object.keys(target).length ? { target } : {}), ...(get("outcome") ? { outcome: get("outcome") } : {}), ...(get("effectiveFrom") ? { effectiveFrom: new Date(get("effectiveFrom") + "Z").toISOString() } : {}), ...(get("effectiveUntil") ? { effectiveUntil: new Date(get("effectiveUntil") + "Z").toISOString() } : {}) };
        });
        data.payload = { name: str("name"), divisionId: str("divisionId"), jobVersionId: str("jobVersionId"), period: str("period"), timezone: str("timezone"), effectiveAt: utc("effectiveAt"), metrics: configured };
      } else if (mode === "PIP") {
        data.payload = { title: str("title"), managerId: str("managerId"), reason: str("reason"), workerMessage: str("workerMessage"), ...(canPrivate ? { privateNote: str("privateNote") } : {}), startAt: utc("startAt"), reviewAt: utc("reviewAt"), requiredAck: f.get("requiredAck") === "on", objectives: objectives.map(i => ({ key: str(`objective.${i}.key`), objective: str(`objective.${i}.objective`), baseline: str(`objective.${i}.baseline`), expectedImprovement: str(`objective.${i}.expectedImprovement`), source: str(`objective.${i}.source`), dueAt: utc(`objective.${i}.dueAt`), reviewAt: utc(`objective.${i}.reviewAt`), status: str(`objective.${i}.status`), notes: str(`objective.${i}.notes`) })), supportActions: supports.map(i => ({ description: str(`support.${i}.description`), ...(str(`support.${i}.reference`) ? { reference: refs(`support.${i}.reference`)[0] } : {}) })) };
        if (command.operation === "PIP_EDIT") data.reason = str("changeReason");
      } else {
        data = { ...data, comment: str("comment"), evidence: refs("evidence") };
        if (mode === "PIP_REVIEW") Object.assign(data, { progress: str("progress"), ...(canPrivate ? { privateNote: str("privateNote") } : {}), nextAction: str("nextAction"), released: f.get("released") === "on" });
      }
    } catch { return { error: "Check dates and required fields." }; }
    f.set("operation", "PERFORMANCE"); f.set("command", JSON.stringify(data)); const result = await applicationAction(s, f); if (result.success) router.refresh(); return result;
  }, {});
  const input = (name: string, label: string, value?: string | number | null, type = "text", required = true) => <TextField aria-label={label} name={name} type={type} defaultValue={value ?? undefined} isRequired={required} maxLength={type === "text" ? 200 : undefined} step={type === "number" || (mode === "PIP" && type === "datetime-local") ? "any" : undefined} min={type === "number" ? 0 : undefined} label={label} />;
  const area = (name: string, label: string, value?: string | null, required = true) => <TextAreaField aria-label={label} name={name} defaultValue={value ?? undefined} isRequired={required} maxLength={2000} label={label} />;
  const select = (name: string, label: string, choices: Choice[], value?: string, required = true) => <ChoiceField aria-label={label} name={name} defaultValue={value ?? ""} required={required} label={label}
      options={[{ value: "", label: "Select" }, ...choices.map(c => ({ value: c.id, label: c.name }))]} />;
  const options = (values: string[]) => values.map(id => ({ id, name: id.replaceAll("_", " ") }));
  const dt = (s?: string) => mode === "PIP" ? s?.replace(/Z$/, "") : s?.slice(0,16);
  const evidenceChoices = evidence.map(e => ({ id: e.type + ":" + e.id, name: e.type.replaceAll("_", " ") + " / " + e.name }));
  const add = (label: string, callback: () => void, disabled: boolean) => <Button type="button" title={label} aria-label={label} onClick={callback} isDisabled={disabled}><Plus aria-hidden="true" size={18} />{mode==="PIP" && label}</Button>;
  const remove = (label: string, callback: () => void, disabled: boolean) => <Button type="button" title={label} aria-label={label} onClick={callback} isDisabled={disabled}><Trash2 size={18} /></Button>;
  const saveLabel = mode === "PIP_RESPONSE" ? "Submit response" : mode === "PIP_REVIEW" ? "Save plan review" :
    mode === "PIP" ? (pip ? "Save plan changes" : "Create plan") : "Save";
  return <Form method="post" aria-busy={pending} className="nj-form nj-performance-editor" onSubmit={e => { e.preventDefault(); if (pending || state.success) return; const f = new FormData(e.currentTarget); startTransition(() => action(f)); }}><HiddenField name="realm" value={realm} />
    {mode === "FRAMEWORK" && <>{input("name", "Framework name", framework?.name)}{select("divisionId", "Division", divisions, framework?.divisionId)}{select("jobVersionId", "Published job version", jobs, framework?.jobVersionId)}{select("period", "Measurement period", options(["DAILY", "WEEKLY", "MONTHLY", "CUSTOM"]), framework?.period)}{input("timezone", "Period timezone", framework?.timezone ?? "UTC")}{input("effectiveAt", "Effective date (UTC)", dt(framework?.effectiveAt), "datetime-local")}
      <div className="nj-editor-items">{metrics.map(i => { const m = framework?.metrics[i]; return <fieldset key={i}><legend>Metric {metrics.indexOf(i) + 1}</legend>{input(`metric.${i}.key`, "Metric key", m?.key)}{input(`metric.${i}.name`, "Metric name", m?.name)}{area(`metric.${i}.description`, "Definition", m?.description)}{input(`metric.${i}.unit`, "Unit", m?.unit)}{select(`metric.${i}.category`, "Category", options(["ACTIVITY", "QUALITY", "TIMELINESS", "COMPLETION", "FOLLOW_UP", "LEARNING", "COMPLIANCE", "CUSTOM"]), m?.category)}{select(`metric.${i}.source`, "Evidence source", options(metricSource.options), m?.source)}{select(`metric.${i}.method`, "Calculation", options(["COUNT", "PERCENTAGE"]), m?.method)}{select(`metric.${i}.direction`, "Preferred direction", options(["HIGHER", "LOWER", "RANGE"]), m?.direction)}{select(`metric.${i}.visibility`, "Visibility", options(["WORKER", "MANAGEMENT"]), m?.visibility)}{input(`metric.${i}.outcome`, "Lead outcome state (only for lead outcome)", m?.outcome, "text", false)}{["min", "max", "attentionMin", "attentionMax"].map(k => <div key={k}>{input(`metric.${i}.${k}`, ({ min: "Expected minimum", max: "Expected maximum", attentionMin: "Attention minimum", attentionMax: "Attention maximum" })[k as "min"], m?.target?.[k as "min"], "number", false)}</div>)}{input(`metric.${i}.effectiveFrom`, "Metric effective from (UTC)", dt(m?.effectiveFrom), "datetime-local", false)}{input(`metric.${i}.effectiveUntil`, "Metric effective until (UTC)", dt(m?.effectiveUntil), "datetime-local", false)}<Checkbox value="on" name={`metric.${i}.active`} defaultSelected={m?.active ?? true}>Active metric</Checkbox>{remove("Remove metric", () => setMetrics(v => v.filter(n => n !== i)), metrics.length === 1)}</fieldset>; })}{add("Add metric", () => { const id = next.current.metric++; setMetrics(v => [...v, id]); }, metrics.length >= 30)}</div></>}
    {mode === "PIP" && <>{input("title", "Plan title", pip?.title)}{select("managerId", "Responsible manager", managers, pip?.managerId)}{area("reason", "Management reason", pip?.reason)}{area("workerMessage", "Worker-visible guidance", pip?.workerMessage)}{canPrivate && area("privateNote", "Private management note", pip?.privateNote, false)}{input("startAt", "Start date (UTC)", dt(pip?.startAt), "datetime-local")}{input("reviewAt", "Review date (UTC)", dt(pip?.reviewAt), "datetime-local")}<Checkbox value="on" name="requiredAck" defaultSelected={pip?.requiredAck}>Require worker acknowledgement</Checkbox>
      <div className="nj-editor-items">{objectives.map(i => { const o = pip?.objectives[i]; return <fieldset key={i}><legend>Improvement objective {objectives.indexOf(i) + 1}</legend>{input(`objective.${i}.key`, "Objective key", o?.key)}{area(`objective.${i}.objective`, "Objective", o?.objective)}{area(`objective.${i}.baseline`, "Evidence-backed baseline", o?.baseline)}{area(`objective.${i}.expectedImprovement`, "Expected improvement", o?.expectedImprovement)}{select(`objective.${i}.source`, "Objective evidence source", options(metricSource.options), o?.source)}{input(`objective.${i}.dueAt`, "Objective due date (UTC)", dt(o?.dueAt), "datetime-local")}{input(`objective.${i}.reviewAt`, "Objective review date (UTC)", dt(o?.reviewAt), "datetime-local")}{select(`objective.${i}.status`, "Objective status", options(["PENDING", "IN_PROGRESS", "MET", "NEEDS_SUPPORT"]), o?.status ?? "PENDING")}{area(`objective.${i}.notes`, "Objective guidance", o?.notes, false)}{remove("Remove objective", () => setObjectives(v => v.filter(n => n !== i)), objectives.length === 1)}</fieldset>; })}{add("Add objective", () => { const id = next.current.objective++; setObjectives(v => [...v, id]); }, objectives.length >= 20)}
      {supports.map(i => <fieldset key={i}><legend>Support action {supports.indexOf(i) + 1}</legend>{area(`support.${i}.description`, "Support action", pip?.supportActions[i]?.description)}{select(`support.${i}.reference`, "Existing supporting work or resource", evidenceChoices, pip?.supportActions[i]?.reference ? pip.supportActions[i].reference!.type + ":" + pip.supportActions[i].reference!.id : undefined, false)}{remove("Remove support action", () => setSupports(v => v.filter(n => n !== i)), false)}</fieldset>)}{add("Add support action", () => { const id = next.current.support++; setSupports(v => [...v, id]); }, supports.length >= 20)}</div>{command.operation === "PIP_EDIT" && area("changeReason", "Reason for plan amendment")}</>}
    {["PIP_REVIEW", "PIP_RESPONSE"].includes(mode) && <>{mode === "PIP_REVIEW" && select("progress", "Review outcome", options(["PROGRESSING", "NEEDS_MORE_SUPPORT", "MEETS_EXPECTATION", "NOT_MEETING_EXPECTATION"]))}{area("comment", mode === "PIP_REVIEW" ? "Review comments" : "Your comments")}{mode === "PIP_REVIEW" && <>{canPrivate && area("privateNote", "Private management note", undefined, false)}{area("nextAction", "Next support action")}<Checkbox value="on" name="released">Release review feedback to worker</Checkbox></>}<ChoiceField name="evidence" multiple aria-label="Supporting evidence" label="Supporting evidence"
      options={evidenceChoices.map(c => ({ value: c.id, label: c.name }))} /></>}
    <Checkbox value="on" name="confirmed" isRequired isDisabled={pending || !!state.success}>Confirm {mode === "FRAMEWORK" ? "framework configuration" : mode === "PIP" ? "plan configuration" : "submission"}</Checkbox><SubmitButton color="primary" className="button" pending={pending} pendingLabel="Saving..." isDisabled={!!state.success}>{saveLabel}</SubmitButton>{state.error && <Feedback tone="danger">{state.error}</Feedback>}{state.success && <Feedback tone="success" toast>{state.success}</Feedback>}
  </Form>;
}
