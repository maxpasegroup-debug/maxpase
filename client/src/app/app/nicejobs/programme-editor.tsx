"use client";
import { HiddenField } from "@client/components/ui/hidden-field";
import { ChoiceField } from "@client/components/ui/choice-field";
import { TextAreaField } from "@client/components/ui/form-fields";
import { useState } from "react";
import { ApplicationCommand } from "./application-form";
import { emptyProgramme, programmeConfiguration, type ProgrammeConfiguration } from "@server/services/nicejobs/programme-configuration";

export function ProgrammeEditor({ realm, versionId, revision, initial, accounts }: { realm: string; versionId: string; revision: number; initial: Record<string, unknown> | null; accounts: { id: string; displayName: string }[] }) {
  const parsed = programmeConfiguration.safeParse(initial?.programmeSetup);
  const [setup, setSetup] = useState<ProgrammeConfiguration>(parsed.success ? parsed.data : emptyProgramme);
  const update = (key: keyof ProgrammeConfiguration, value: string | null) => setSetup(previous => ({ ...previous, [key]: value }));
  return <ApplicationCommand realm={realm} operation="CONFIGURE" versionId={versionId} revision={revision} label="Save programme setup">
    <HiddenField name="configuration" value={JSON.stringify({ ...initial, schemaVersion: 1, programmeSetup: setup })} />
    <fieldset><legend>Responsible accounts</legend>{([
      ["managerUserId", "Reporting manager account"], ["publicationReviewerUserId", "Publication reviewer account"], ["ojtReviewerUserId", "OJT reviewer account"], ["readinessReviewerUserId", "Readiness reviewer account"]
    ] as const).map(([key, label]) => <div key={key} className="nj-field"><ChoiceField value={setup[key] ?? ""} label={label} onValueChange={selectedValue => update(key, selectedValue || null)}
      options={[{ value: "", label: "Not nominated" }, ...(setup[key] && !accounts.some(account => account.id === setup[key]) ? [{ value: setup[key]!, label: "Saved account unavailable" }] : []), ...accounts.map(account => ({ value: account.id, label: account.displayName }))]} /></div>)}</fieldset>
    <fieldset><legend>Approval evidence</legend>{([
      ["engagementApproval", "Engagement approval reference"], ["compensationApproval", "Compensation, incentives and payment terms approval reference"], ["policyApproval", "Legal / policy review reference for the current versions"]
    ] as const).map(([key, label]) => <div key={key} className="nj-field"><TextAreaField maxLength={1000} value={setup[key] ?? ""} onChange={event => update(key, event.target.value || null)} label={label} /></div>)}</fieldset>
    <TextAreaField maxLength={4000} value={setup.trainingOutcomes} onChange={event => update("trainingOutcomes", event.target.value)} label="Training outcomes and readiness expectations" />
  </ApplicationCommand>;
}
