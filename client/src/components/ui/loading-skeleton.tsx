import { Skeleton } from "@heroui/skeleton";
import type { ReactNode } from "react";
import { LoadingDoor } from "./loading-door";
import styles from "./loading-skeleton.module.css";

function Placeholder({ label, children, branded = false }: { label: string; children: ReactNode; branded?: boolean }) {
  return <div role="status">
    {branded ? <div className={styles.loadingHeading}><LoadingDoor themed />{label}</div> :
      <span className={styles.statusText}>{label}</span>}
    <div className={styles.shapes} aria-hidden="true">{children}</div>
  </div>;
}

function TextLines() {
  return <div className={styles.lines}>
    <Skeleton className={styles.title} />
    <Skeleton className={styles.line} />
  </div>;
}

export function ResponseSkeleton({ label }: { label: string }) {
  return <Placeholder label={label}><TextLines /></Placeholder>;
}

export function IntroductionSkeleton({ player, count, label }: { player: boolean; count: number; label: string }) {
  return <Placeholder label={label}>
    {player ? <>
      <Skeleton className={styles.media} />
      <Skeleton className={styles.line} />
    </> : <>
      <Skeleton className={styles.line} />
      <div className={styles.languages}>
        {Array.from({ length: count }, (_, index) => <div className={styles.language} key={index}><TextLines /></div>)}
      </div>
    </>}
    <Skeleton className={styles.action} />
  </Placeholder>;
}

export function OpportunitiesSkeleton({ label, branded = false }: { label: string; branded?: boolean }) {
  return <Placeholder label={label} branded={branded}>
    <Skeleton className={styles.filters} />
    {[0, 1, 2].map(row => <div className={styles.record} key={row}>
      <TextLines /><Skeleton className={styles.shortLine} />
    </div>)}
  </Placeholder>;
}

export function WorkspaceSkeleton({ label }: { label: string }) {
  return <section className={styles.workspace}>
    <Placeholder label={label} branded>
      <Skeleton className={styles.banner} />
      <div className={styles.panels}>
        {[0, 1, 2].map(panel => <div className={styles.record} key={panel}><TextLines /></div>)}
      </div>
    </Placeholder>
  </section>;
}

export function DashboardHeaderSkeleton() {
  return <header aria-hidden="true" className={`nj-dashboard-header ${styles.headerSkeleton}`}>
    <div className={styles.headerGroup}>
      <Skeleton className={styles.brandMark} />
      <div className={styles.brandLines}><Skeleton className={styles.brandTitle} /><Skeleton className={styles.brandSubtitle} /></div>
    </div>
    <div className="nj-dashboard-primary">
      {[0, 1, 2, 3].map(item => <Skeleton key={item} className={styles.navItem} />)}
    </div>
    <div className="nj-dashboard-tools">
      <Skeleton className={styles.headerBell} />
      <div className={styles.headerGroup}><Skeleton className={styles.headerAvatar} /><Skeleton className={`nj-profile-name ${styles.accountName}`} /></div>
    </div>
  </header>;
}

export function ProfileSkeleton() {
  return <Placeholder label="Loading your profile" branded>
    <div className={styles.profile}>
      <div className={styles.profileCard}>
        <div className={styles.identityRow}>
          <Skeleton className={styles.profileAvatar} />
          <TextLines />
          <Skeleton className={styles.editAction} />
        </div>
        <div className={styles.profileShortcuts}><Skeleton /><Skeleton /></div>
      </div>
      <div className={styles.profileBody}>
        <div className={styles.profileColumn}>
          <div className={styles.profileCard}>
            <Skeleton className={styles.title} />
            <Skeleton className={styles.profileField} />
            <TextLines />
          </div>
          <div className={styles.profileCard}>
            <Skeleton className={styles.title} />
            <Skeleton className={styles.shortLine} />
            <Skeleton className={styles.line} />
          </div>
        </div>
        <div className={styles.profileCard}>
          <Skeleton className={styles.title} />
          {[0, 1, 2, 3].map(row => <div key={row} className={styles.settingRow}>
            <Skeleton className={styles.settingIcon} /><Skeleton className={styles.line} />
          </div>)}
        </div>
      </div>
    </div>
  </Placeholder>;
}
