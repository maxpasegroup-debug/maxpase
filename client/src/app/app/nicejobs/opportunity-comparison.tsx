import { Link } from "@client/components/ui/navigation";
import { Card } from "@client/components/ui/primitives";
import type { workforceCommandCenter } from "@server/services/nicejobs/command-center";
import type { LaunchOpportunityCode } from "@server/services/nicejobs/in-house-opportunity";
import styles from "./opportunity-comparison.module.css";

type Partners = Awaited<ReturnType<typeof workforceCommandCenter.executiveOverview>>["outcomes"]["comparison"];
const measures = [
  { key: "assignments", label: "Opportunity assignments" },
  { key: "activePeople", label: "People active in role" },
  { key: "pending", label: "Admissions pending verification" },
  { key: "eligible", label: "Verified eligible admissions" },
] as const;
const numbers = new Intl.NumberFormat("en-IN");

export function OpportunityComparison({ partners, partnerHref }: { partners: Partners; partnerHref: (code: LaunchOpportunityCode) => string }) {
  if (!partners.length) return null;
  return <Card as="section" shadow="none" id="opportunity-comparison" className={styles.panel} aria-labelledby="opportunity-comparison-title">
    <header className={styles.heading}><h2 id="opportunity-comparison-title">Opportunity performance comparison</h2>
      <p id="opportunity-comparison-note">Counts as of the dashboard update. Bars use the same scale within each row.</p></header>
    <div className={styles.body}><table aria-labelledby="opportunity-comparison-title" aria-describedby="opportunity-comparison-note">
      <thead><tr><th scope="col">Measure</th>{partners.map(partner =>
        <th key={partner.code} scope="col"><Link href={partnerHref(partner.code) + "#opportunity-metrics"} prefetch={false}>{partner.name}</Link></th>
      )}</tr></thead>
      <tbody>{measures.map(({ key, label }) => {
        const values = partners.map(partner => partner[key]);
        if (values.every(value => value === null)) return null;
        const peak = Math.max(1, ...values.map(value => value ?? 0));
        return <tr key={key}><th scope="row">{label}</th>{partners.map(partner => {
          const value = partner[key];
          return <td key={partner.code}>
            {value === null ? "Unavailable" : <><strong>{numbers.format(value)}</strong>
              <span className={styles.track} aria-hidden="true"><span style={{ width: `${value * 100 / peak}%` }} /></span>
            </>}
          </td>;
        })}</tr>;
      })}</tbody>
    </table></div>
  </Card>;
}
