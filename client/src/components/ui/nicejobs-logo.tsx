import { Image } from "./media";
import styles from "./nicejobs-logo.module.css";

export function NiceJobsLogo({ symbolOnly = false, tone, className = "", alt = "NiceJobs" }: {
  symbolOnly?: boolean;
  tone?: "sage";
  className?: string;
  alt?: string;
}) {
  const asset = symbolOnly ? "nicejobs-open-door-mark" : "nicejobs-open-door";
  return <Image
    src={`/images/${asset}${tone ? `-${tone}` : ""}.png`}
    width={symbolOnly ? 256 : 792} height={symbolOnly ? 256 : 193}
    data-tone={tone}
    className={`${symbolOnly ? styles.symbol : styles.wordmark} ${className}`}
    alt={alt} unoptimized loading="eager"
  />;
}
