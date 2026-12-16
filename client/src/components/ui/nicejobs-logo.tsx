import { Image } from "./media";
import styles from "./nicejobs-logo.module.css";

export function NiceJobsLogo({ symbolOnly = false, themed = false, className = "", alt = "NiceJobs" }: {
  symbolOnly?: boolean;
  themed?: boolean;
  className?: string;
  alt?: string;
}) {
  const src = symbolOnly ? "/images/nicejobs-open-door-mark.png" : "/images/nicejobs-open-door.png";
  const classes = `${symbolOnly ? styles.symbol : styles.wordmark} ${className}`;
  if (themed) {
    return <span className={`${classes} ${styles.themed}`} role={alt ? "img" : undefined}
      aria-label={alt || undefined} aria-hidden={alt ? undefined : true}
      style={{ maskImage: `url(${src})` }} />;
  }
  return <Image
    src={src}
    width={symbolOnly ? 256 : 792} height={symbolOnly ? 256 : 193}
    className={classes}
    alt={alt} unoptimized loading="eager"
  />;
}
