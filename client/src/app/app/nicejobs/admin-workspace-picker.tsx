"use client";

import { useState } from "react";
import { ArrowUpRight, BookOpen, BriefcaseBusiness, ChartNoAxesCombined, ClipboardCheck, Folders, GraduationCap, Headset, LayoutGrid, Settings2, UserRoundCheck, UsersRound, Wallet } from "lucide-react";
import type { AdminWorkArea } from "@client/lib/admin-work-areas";
import { NativeSelect } from "@client/components/ui/form-fields";
import { DirectorWorkspaceLink } from "./director-workspace-menu";
import styles from "./director-dashboard.module.css";

const tasks = [
  { view: "templates", label: "Job postings", detail: "Manage roles and vacancies", Icon: BriefcaseBusiness },
  { view: "applications", label: "Review applications", detail: "Applicants, interviews and offers", Icon: ClipboardCheck },
  { view: "registered-participants", label: "Find a participant", detail: "Profiles and account details", Icon: UsersRound },
  { view: "registration-review", label: "Review registrations", detail: "New sign-ups and approvals", Icon: UserRoundCheck },
  { view: "content-management", label: "Content library", detail: "Files, links and learning materials", Icon: Folders },
  { view: "participant-support-queue", label: "Participant support", detail: "Questions and support requests", Icon: Headset },
  { view: "training-management", label: "Manage training", detail: "Lessons and activities", Icon: GraduationCap },
  { view: "finance-incentives", label: "Review incentives", detail: "Awards and decisions", Icon: Wallet },
];
const areaIcons: Record<string, typeof LayoutGrid> = { jobs: BriefcaseBusiness, people: UsersRound, learning: BookOpen, finance: Wallet, reports: ChartNoAxesCombined, settings: Settings2 };

export function AdminWorkspacePicker({ areas }: { areas: AdminWorkArea[] }) {
  const [selected, setSelected] = useState("common");
  const groups = areas.map(area => ({ ...area, entries: area.entries.filter(entry => entry.view !== "office-admin") })).filter(area => area.entries.length);
  const entries = groups.flatMap(area => area.entries);
  const common = tasks.flatMap(task => entries.filter(entry => entry.view === task.view)).slice(0, 6);
  const showCommon = common.length > 0 && (groups.length > 1 || common.length < entries.length);
  const choices = [...(showCommon ? [{ key: "common", label: "Common tasks", entries: common }] : []), ...groups];
  const area = choices.find(choice => choice.key === selected) ?? choices[0];
  if (!area) return null;

  return <section className={styles.panel} aria-labelledby="admin-workspaces-heading">
    <header className={styles.panelHeading}>
      <h2 id="admin-workspaces-heading">Workspaces</h2>
      {choices.length > 1 && <label className={styles.areaPicker}>Work area
        <NativeSelect value={area.key} onChange={event => setSelected(event.target.value)} aria-controls="admin-workspace-links">
          {choices.map(choice => <option key={choice.key} value={choice.key}>{choice.label}</option>)}
        </NativeSelect>
      </label>}
    </header>
    <nav id="admin-workspace-links" className={styles.workspaceTiles} aria-label={area.label + " shortcuts"}>
      {area.entries.map(entry => {
        const task = tasks.find(item => item.view === entry.view);
        const Icon = task?.Icon ?? areaIcons[area.key] ?? LayoutGrid;
        return <DirectorWorkspaceLink key={entry.view} entry={entry}>
          <span className={styles.tileIcon} data-view={entry.view}><Icon size={20} aria-hidden="true"/></span>
          <span><strong>{area.key === "common" && task ? task.label : entry.label}</strong>{task && <small>{task.detail}</small>}</span>
          <ArrowUpRight size={15} aria-hidden="true"/>
        </DirectorWorkspaceLink>;
      })}
    </nav>
  </section>;
}
