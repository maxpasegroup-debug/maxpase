import { randomUUID } from "node:crypto";
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, ClipboardList, GraduationCap, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { ConfirmAdmissionForm, ProgrammeFilter, TrackerParticipantForm } from "@client/app/app/nicejobs/tracker-participant-form";
import { participantStatusLabels, type ParticipantStatus } from "@client/lib/admission-tracker";
import { Feedback } from "@client/components/ui/feedback";
import { Link } from "@client/components/ui/navigation";
import { dashboardRead } from "@server/services/nicejobs/participant-dashboard";
import { trackerParticipants } from "@server/services/nicejobs/tracker-participants";
import ui from "@client/app/app/nicejobs/overview.module.css";
import styles from "@client/app/app/nicejobs/admission-tracker.module.css";

function AdmissionStatus({ status, confirmed }: { status: string; confirmed?: boolean }) {
  return <span className={styles.status} data-status={status}>{confirmed ? "Confirmed" : participantStatusLabels[status as ParticipantStatus]}</span>;
}

function EmptyRegister({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className={styles.empty}>
    <span className={styles.emptyMark} aria-hidden="true"><ClipboardList size={30} strokeWidth={1.5}/></span>
    <h3>{title}</h3><p>{children}</p>{action}
  </div>;
}

export async function ProgrammeParticipants({ userId, base, realm, programmeId, after, editId, adding, saved, leadParams, admin = false }: {
  userId: string; base: string; realm: string; programmeId: string; after: string; editId: string; adding: boolean;
  saved?: string; admin?: boolean; leadParams?: Record<string, string>;
}) {
  const rosterParams = new URLSearchParams({ view: admin ? "programme-admissions" : "admission-tracker", ...leadParams });
  if (programmeId) rosterParams.set("programmeId", programmeId);
  if (after) rosterParams.set("participantAfter", after);
  const href = (changes: Record<string, string> = {}) => {
    const params = new URLSearchParams(rosterParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    return base + "?" + params;
  };
  const { data } = await dashboardRead(() => trackerParticipants.read(userId, { programmeId, after, editId }));
  const heading = <header className={styles.heading}><h1 className={ui.heading}>Admission Tracker</h1>
    <p>{admin ? "Review learners and admissions across NICEJOBS programmes." : "Record learners and follow admissions for your assigned programmes."}</p></header>;
  if (!data) return <>{heading}<section className={styles.panel}><EmptyRegister title="Admissions could not be loaded"
    action={<Link href={href()}>Reload tracker <ArrowRight size={15}/></Link>}>Try opening your register again.</EmptyRegister></section></>;

  const { programmes, previousProgrammes, rows, editing } = data;
  const editable = (id: string) => programmes.some(p => p.id === id);
  const all = new Map([...programmes, ...previousProgrammes].map(p => [p.id, p.name]));
  const unlinked = <EmptyRegister title={admin ? "No active programmes" : "No programmes assigned yet"} action={!admin &&
    <Link href={base + "?view=worker-profile&section=about"}>Review my profile <ArrowRight size={15}/></Link>}>
    {admin ? "Add a NICEJOBS programme or link a programme to a published job." : "Programmes appear automatically when your profile and completed Journey levels meet a linked role’s requirements."}
  </EmptyRegister>;
  if (editId || adding) {
    const historical = editing && (editing.credit || !editable(editing.programme.id));
    const title = editId ? historical || !editing ? "Admission details" : "Edit admission" : "Add admission";
    return <><header className={styles.heading}>
      <Link href={href()} className={styles.back}><ArrowLeft size={15}/> Admission Tracker</Link>
      <h1 className={ui.heading}>{title}</h1>
    </header>
    {editId && !editing ? <section className={styles.panel}><EmptyRegister title="Admission unavailable">Return to the tracker to view your admissions.</EmptyRegister></section>
      : historical && editing ? <section className={styles.formPanel}>
        <div className={styles.recordTitle}><h2>{editing.name}</h2><AdmissionStatus status={editing.status} confirmed={!!editing.credit}/></div>
        <dl className={styles.facts}>{[["Programme", editing.programme.name], ["Phone number", editing.phone],
          ["Email address", editing.email], ["Follow-up notes", editing.notes]].map(([label, value]) =>
          value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <p className={ui.muted}>{editing.credit ? "An administrator confirmed this admission and credited the participant’s wallet." : "This record is read-only because the programme is no longer assigned to you."}</p>
      </section>
      : programmes.length ? <section className={styles.formPanel}><TrackerParticipantForm
        key={editing ? editing.id + "-" + editing.revision : "new"} realm={realm} requestId={randomUUID()}
        cancelHref={href()} programmes={editing && !data.owner && editing.ownerId !== userId ? programmes.filter(p => p.id === editing.programme.id) : programmes} record={editing ?? undefined}
        programmeId={editing?.programme.id ?? (editable(programmeId) ? programmeId : programmes.length === 1 ? programmes[0].id : "")}/></section>
      : <section className={styles.panel}>{unlinked}</section>}
      {admin && data.owner && editing && !historical && editing.status !== "ENROLLED" &&
        <p className={ui.muted}>To credit an admission incentive, save the learner as Enrolled, then reopen the record to confirm it.</p>}
      {admin && data.owner && editing?.status === "ENROLLED" && !editing.credit && <section className={styles.formPanel}>
        {data.options.length ? <ConfirmAdmissionForm realm={realm} record={editing} options={data.options} back={href({savedAdmission: "confirmed"})}/>
          : <p>Wallet confirmation requires an independent admin and a participant with an active role linked to this programme. Payment-verified roles use the finance admission workflow.</p>}
      </section>}</>;
  }

  return <>{heading}
    {saved === "confirmed" && <Feedback tone="success">Admission confirmed and incentive credited.</Feedback>}
    {saved === "added" || saved === "updated" ? <Feedback tone="success">{saved === "added" ? "Admission added." : "Admission updated."}</Feedback> : null}
    <section className={styles.panel} aria-labelledby="admission-register">
      <header className={styles.toolbar}><div className={styles.registerTitle}>
        <span className={styles.registerIcon}><GraduationCap size={21} aria-hidden="true"/></span>
        <h2 id="admission-register">Programme admissions</h2></div>
        {programmes.length > 0 && <Link className={ui.button} href={href({ participantForm: "new" })}><Plus size={16}/> Add admission</Link>}
      </header>
      {(all.size > 1 || programmeId) && <div className={styles.filter}><ProgrammeFilter key={programmeId} base={href({ participantAfter: "", programmeId: "" })}
        selected={programmeId} options={Array.from(all, ([value, label]) => ({ value, label }))}/></div>}
      {rows.length ? <>
        <div className={styles.columns} aria-hidden="true"><span>Learner</span><span>Programme</span><span>Status</span></div>
        <ul className={styles.rows}>{rows.map(row => <li key={row.id}>
          <Link href={href({ editParticipant: row.id })} className={styles.row}>
            <strong className={styles.name}>{row.name}</strong><span className={styles.programme}><BookOpen size={14} aria-hidden="true"/>{row.programme.name}</span>
            <AdmissionStatus status={row.status} confirmed={!!row.credit}/><ChevronRight size={16} className={styles.chevron} aria-hidden="true"/>
          </Link>
        </li>)}</ul></>
        : after ? <EmptyRegister title="End of the register">You’ve reached the last page of admissions.</EmptyRegister>
        : !all.size ? unlinked
        : <EmptyRegister title={programmeId ? "No admissions for this programme" : "No admissions recorded yet"}>
          {programmes.length && (!programmeId || editable(programmeId)) ? "Add an admission to record a learner and their current status."
            : "Choose another programme to see its admissions."}</EmptyRegister>}
      {(after || data.after) && <nav className={styles.pagination} aria-label="Admission pages">
        {after && <Link href={href({ participantAfter: "" })}><ArrowLeft size={15}/> First page</Link>}
        {data.after && <Link href={href({ participantAfter: data.after })}>More admissions <ArrowRight size={15}/></Link>}
      </nav>}
    </section></>;
}
