import { NiceJobsLogo } from "@client/components/ui/nicejobs-logo";
import { AppearanceButton } from "@client/components/ui/appearance";
import { Anchor, Link } from "@client/components/ui/navigation";
import type { portalPaths } from "@server/services/portals/sites";
import { ArrowUp, BriefcaseBusiness, Headphones, Mail, MapPin, Phone } from "lucide-react";
import { StartNow } from "./account-drawer";
import { jobsContact } from "./landing-data";
import styles from "./landing-footer.module.css";

function FooterLinks({ title, links }: { title: string; links: { label: string; href: string }[] }) {
  return <nav className={styles.group} aria-label={title}>
    <h2>{title}</h2>
    <ul>{links.map(({ label, href }) => <li key={href}><Link href={href}>{label}</Link></li>)}</ul>
  </nav>;
}

export function LandingFooter({ paths, signedIn }: { paths: ReturnType<typeof portalPaths>; signedIn: boolean }) {
  const IntroIcon = signedIn ? BriefcaseBusiness : Headphones;
  const base = paths.home.replace(/\/$/, "");
  return <footer className={styles.footer}>
    <div className={styles.inner}>
      <div className={styles.overview}>
        <div className={styles.identity}>
          <Link className={styles.wordmark} href={paths.home} aria-label="NICEJOBS home"><NiceJobsLogo /></Link>
          <p>Explore part-time roles with AIRA Career Hub. Your workspace brings your applications, training and assignments together.</p>
        </div>
        <section className={styles.intro} aria-labelledby="footer-intro-title">
          <IntroIcon size={25} strokeWidth={1.7} aria-hidden="true" />
          <div>
            <h2 id="footer-intro-title">{signedIn ? "Your workspace" : "Create your account"}</h2>
            <p>{signedIn ? "Review your applications, training and next steps." : "Verify your email to hear the welcome introduction in your preferred language."}</p>
            {signedIn ? <Link href={paths.gateway} className={styles.listenButton}>Open workspace</Link>
              : <StartNow signup={paths.signup} label="Register now" className={styles.listenButton} />}
          </div>
        </section>
      </div>

      <div className={styles.directory}>
        <FooterLinks title="Explore NICEJOBS" links={[
          { label: "Current openings", href: paths.opportunities },
          { label: "How it works", href: "#experience" },
          { label: "Roles and responsibilities", href: "#roles" },
          { label: "Before you apply", href: "#questions" }
        ]} />
        <FooterLinks title="Your account" links={[
          signedIn ? { label: "My profile", href: paths.gateway + "?view=worker-profile" } : { label: "Sign in", href: paths.login },
          { label: "Reset your PIN", href: `${base}/reset-password` },
          { label: "Verify your email", href: `${base}/verify-email` },
          { label: "Workspace guide", href: "#workspace" }
        ]} />
        <section className={styles.group} aria-labelledby="footer-contact-title">
          <h2 id="footer-contact-title">Contact the team</h2>
          <address>
            <Anchor href={`mailto:${jobsContact.email}`}><Mail size={17} aria-hidden="true" />{jobsContact.email}</Anchor>
            <Anchor href={jobsContact.phone.href}><Phone size={17} aria-hidden="true" />{jobsContact.phone.label}</Anchor>
            <Anchor href="#contact"><MapPin size={17} aria-hidden="true" />Kozhikode office &amp; directions</Anchor>
          </address>
        </section>
      </div>

      <div className={styles.finePrint}>
        <p>Participation is free. Opportunities and incentives depend on eligibility, availability, verified results and their published terms. Employment, placement and income are not guaranteed.</p>
        <div className={styles.utilities}>
          <p>Operated by AIRA Skill City Private Limited.</p>
          <nav aria-label="Footer policies and settings">
            <Link href={`${base}/terms`}>Terms</Link>
            <Link href={`${base}/privacy`}>Privacy</Link>
            <AppearanceButton />
          </nav>
          <Anchor className={styles.backToTop} href="#hero">Back to top <ArrowUp size={16} aria-hidden="true" /></Anchor>
        </div>
      </div>
    </div>
  </footer>;
}
