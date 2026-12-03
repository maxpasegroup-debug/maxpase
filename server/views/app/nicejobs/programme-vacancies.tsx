import { databaseUnreachable } from "@server/models/database-errors";
import { publicProgrammeVacancies } from "@server/services/nicejobs/programme-vacancies";
import styles from "@client/app/sites/jobs-ui/programme-vacancies.module.css";

export async function ProgrammeVacancies({ heading: Heading }: { heading: "h2" | "h3" }) {
  const rows = await publicProgrammeVacancies().catch(error => {
    if (databaseUnreachable(error)) return null;
    throw error;
  });
  return <section className={styles.listing} aria-label="Programme vacancies">
    <Heading>Programme vacancies</Heading>
    {rows?.length ? <dl>{rows.map(({ programme, count }) => <div key={programme.id}>
      <dt>{programme.name}</dt><dd>{count.toLocaleString("en-IN")} {count === 1 ? "vacancy" : "vacancies"}</dd>
    </div>)}</dl> : <p>{rows ? "Programme vacancy counts have not been posted yet." : "Vacancy counts are temporarily unavailable."}</p>}
  </section>;
}
