import type { ReactNode } from "react";
import { ChevronRight, Search } from "lucide-react";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { TextField } from "@client/components/ui/form-fields";
import { Button } from "@client/components/ui/primitives";
import { Link } from "@client/components/ui/navigation";
import cards from "@client/app/app/nicejobs/explore-opportunities.module.css";
import styles from "@client/app/app/nicejobs/workspace-discovery.module.css";

export function DiscoveryPage({ title, context, children }: { title: string; context: string; children: ReactNode }) {
  return <div className={cards.explore + " " + styles.page}><header className={cards.heading}><h1>{title}</h1><p>{context}</p></header>{children}</div>;
}

export function DiscoveryFilters({ base, view, label, search, searchName = "search", fields = {}, children, clearHref }: {
  base: string; view: string; label: string; search: string; searchName?: string; fields?: Record<string,string>; children?: ReactNode; clearHref?: string;
}) {
  const id = view + "-" + searchName + "-query";
  return <Form action={base} method="get" role="search" aria-label={label} className={styles.filters}>
    <HiddenField name="view" value={view}/>
    {Object.entries(fields).map(([name, value]) => <HiddenField key={name} name={name} value={value}/>)}
    <div className={cards.field}><label htmlFor={id}>{label}</label>
      <TextField id={id} aria-label={label} type="search" name={searchName} defaultValue={search} maxLength={120} isRequired={view === "search"}
        startContent={<Search size={16} aria-hidden="true"/>}/></div>
    {children}<div className={cards.filterActions}><Button type="submit" color="primary">Search</Button>
      {clearHref && <Link href={clearHref} className={cards.clear}>{view === "search" ? "Clear search" : "Clear filters"}</Link>}</div>
  </Form>;
}

export function ResultLink({ href, title, description }: { href: string; title: string; description?: string | null }) {
  return <li><Link href={href} className={styles.result}><span><strong>{title}</strong>{description && <small>{description}</small>}</span>
    <ChevronRight size={16} aria-hidden="true"/></Link></li>;
}
