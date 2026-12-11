import { Anchor } from "@client/components/ui/navigation";
import styles from "./workforce-control-nav.module.css";

type Tab = { id: string; label: string; href: string };

export function WorkforceControlNav({ current, tabs }: { current: string; tabs: Tab[] }) {
  return <div className={styles.container}><nav aria-label="Workforce control" className={styles.track}>
    {tabs.map(tab => <Anchor key={tab.id} href={tab.href} aria-current={current === tab.id ? "page" : undefined}>{tab.label}</Anchor>)}
  </nav></div>;
}
