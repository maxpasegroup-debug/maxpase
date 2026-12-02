import { Card } from "@client/components/ui/primitives";
import { trendRangeLabel } from "./dashboard-trends";
import styles from "./enquiry-funnel.module.css";

type Funnel = { from: string; to: string; enquiries: number; recorded: number; verified: number };
const counts = new Intl.NumberFormat("en-IN");
const percentages = new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 1 });

function conversionRate(verified: number, enquiries: number) {
  const rate = verified / enquiries;
  if (rate > 0 && rate < .001) return "<0.1%";
  if (rate > .999 && rate < 1) return ">99.9%";
  return percentages.format(rate);
}

export function EnquiryFunnel({ funnel, opportunityName }: { funnel: Funnel; opportunityName: string }) {
  const stages = [
    { label: "Participant enquiries", count: funnel.enquiries },
    { label: "Enquiries with a recorded admission", count: funnel.recorded },
    { label: "Enquiries with a verified admission", count: funnel.verified },
  ];
  return <Card as="section" shadow="none" id="enquiry-funnel" className={styles.panel} aria-labelledby="enquiry-funnel-title">
    <header className={styles.heading}>
      <h2 id="enquiry-funnel-title">Enquiry-to-admission funnel</h2>
      <p className={styles.scope}>{opportunityName} · Enquiries created {trendRangeLabel(funnel.from, funnel.to)} UTC</p>
    </header>
    {funnel.enquiries === 0 ? <p className={styles.empty}>No participant enquiries were created in this date range.</p> : <>
      <div className={styles.body}>
        <dl className={styles.summary}>
          <dt>Verified admission rate</dt>
          <dd>{conversionRate(funnel.verified, funnel.enquiries)}</dd>
        </dl>
        <ol className={styles.stages} aria-label="Enquiries by stage" role="list">
          {stages.map(stage => <li className={styles.stage} key={stage.label}>
            <span>{stage.label}</span><strong>{counts.format(stage.count)}</strong>
            <span className={styles.track} aria-hidden="true"><span style={{ width: (100 * stage.count / funnel.enquiries) + "%" }} /></span>
          </li>)}
        </ol>
      </div>
      <p className={styles.note}>Each enquiry counts once per stage. Linked admissions count through the latest dashboard update, including admissions after this date range.</p>
    </>}
  </Card>;
}
