import { BookOpen, ChevronDown, ClipboardCheck, GraduationCap, ListChecks, type LucideIcon } from "lucide-react";
import layout from "@client/app/app/nicejobs/admin-management.module.css";
import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { Link } from "@client/components/ui/navigation";
import { niceJobsControlHref, niceJobsSidebarView } from "@client/lib/nicejobs-control-navigation";

type Section = { key: string; label: string; Icon: LucideIcon; kind?: string };
type Props = { base: string; query: Record<string, string | string[] | undefined>; adminViews: string[] };

export function AdminSectionNavigation({ base, query, adminViews, sections, label }: Props & { sections: Section[]; label: string }) {
  const available = sections.filter(s => adminViews.includes(s.key));
  if (!available.length) return null;
  const current = niceJobsSidebarView(typeof query.view === "string" ? query.view : "");
  return <details key={current} className={layout.related}>
    <summary>{label}<ChevronDown size={16} aria-hidden="true"/></summary>
    <AdminTabNav aria-label={label}>
      {available.map(({ key, label, Icon, kind }) => <Link key={key} href={niceJobsControlHref(base, key, query) + (kind ? "&kind=" + kind : "")}
      aria-current={key === current ? "page" : undefined}><Icon size={16} strokeWidth={1.7} aria-hidden="true"/><span>{label}</span></Link>)}
    </AdminTabNav>
  </details>;
}

const trainingSections = [
  { key: "onboarding", label: "Orientation and OJT", Icon: ListChecks },
  { key: "my-reviews", label: "Assigned training reviews", Icon: ClipboardCheck },
  { key: "training-management", label: "Training", Icon: GraduationCap },
  { key: "applications", label: "Applications", Icon: BookOpen },
];
export function AdminTrainingNavigation(props: Props) {
  return <AdminSectionNavigation {...props} label="Training workspaces" sections={trainingSections}/>;
}
