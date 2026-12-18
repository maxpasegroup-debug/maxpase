import styles from "./loading-door.module.css";

export function OpeningDoor() {
  return <span className={styles.doorway} aria-hidden="true">
    <svg viewBox="0 0 241 320" fill="currentColor" focusable="false">
      <path fillRule="evenodd" d="M0 26L208 34V309L0 320Z M166 170a13 13 0 1 0 0 26 13 13 0 1 0 0-26Z" />
    </svg>
  </span>;
}

export function LoadingDoor({ themed = false }: { themed?: boolean }) {
  return <span className={themed ? `${styles.badge} ${styles.themed}` : styles.badge} aria-hidden="true">
    <svg viewBox="0 0 241 320" fill={themed ? "currentColor" : "white"} focusable="false">
      <path fillRule="evenodd" d="M0 0h241v310h-28V29H25l120 50v196L0 320z M116 173a12 12 0 1 0 0 24 12 12 0 1 0 0-24z" />
    </svg>
  </span>;
}
