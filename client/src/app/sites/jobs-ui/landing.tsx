import type { ReactNode } from "react";
import { Anchor, Link } from "@client/components/ui/navigation";
import { Card } from "@client/components/ui/primitives";
import { Image } from "@client/components/ui/media";
import { ArrowDown, ArrowDownRight, ArrowUpRight, BriefcaseBusiness, CalendarDays, Compass, GraduationCap, Layers, NotebookPen, TrendingUp, Wallet } from "lucide-react";
import type { portalPaths } from "@server/services/portals/sites";
import styles from "./landing.module.css";
import { StartNow } from "./account-drawer";
import { LandingMotion } from "./landing-motion";
import { ContactSection } from "./contact-section";
import { signupQuestions } from "./landing-data";
import { LandingHeader } from "./landing-header";
import { LandingFooter } from "./landing-footer";
import { Faq } from "./faq-item";

type Paths = ReturnType<typeof portalPaths>;

const heroBenefits = [
  { label: "Learn with Guidance", icon: GraduationCap },
  { label: "Work on Real Tasks", icon: BriefcaseBusiness },
  { label: "Build Practical Skills", icon: Layers },
  { label: "Grow Your Earning Potential", icon: TrendingUp }
] as const;

const experienceBenefits = [
  { title: "Learn", description: "Get guided training and mentorship from experienced professionals.", icon: GraduationCap },
  { title: "Do", description: "Work on real tasks and contribute to actual business projects.", icon: BriefcaseBusiness },
  { title: "Earn", description: "Receive performance-based incentives for verified work and results.", icon: Layers },
  { title: "Grow", description: "Build your skills, confidence and future career opportunities.", icon: TrendingUp }
] as const;

const closingBenefits = [
  { label: "Real Work Experience", icon: BriefcaseBusiness },
  { label: "In-House Opportunities", icon: Layers },
  { label: "Performance-Based Earning Potential", icon: TrendingUp }
] as const;

const workspaceTools = [
  { name: "Today", icon: Compass, text: "Pick up where you left off. Today shows the next action available for your application, training or assignment." },
  { name: "Learn", icon: NotebookPen, text: "Open your assigned lesson, practise the task and check what you need to submit for review." },
  { name: "My Plan", icon: CalendarDays, text: "Once you accept an opportunity, use your goal and the time you have available to build a 30-day plan." },
  { name: "Earnings", icon: Wallet, text: "See which incentives are pending, which credits have been approved and which payments have a transfer receipt." }
] as const;

export function JobsLanding({ paths, name, vacancies }: { paths: Paths; name: string | null; vacancies?: ReactNode }) {
  const signedIn = name !== null;
  const action = signedIn
    ? <Link href={paths.gateway} className={styles.primaryButton}>Open workspace <ArrowUpRight size={18} aria-hidden="true" /></Link>
    : <StartNow signup={paths.signup} />;
  return <LandingMotion>
    <Anchor className={styles.skipLink} href="#hero-title">Skip to content</Anchor>
    <LandingHeader paths={paths} name={name} />
    <main>
    <section className={styles.hero} id="hero" tabIndex={-1} aria-labelledby="hero-title">
      <div className={styles.heroLayout}>
      <div className={styles.heroContent}>
        <h1 id="hero-title" tabIndex={-1}>Your Future<br/>Starts <span>Here.</span></h1>
        <p className={styles.heroDescription}>Find a role, learn the work with a mentor and put your skills into practice on a real assignment.</p>
        <div className={styles.actions}>
          {action}
          <Anchor className={styles.secondaryDark} href="#experience">How NICEJOBS Works <ArrowDownRight size={17} aria-hidden="true"/></Anchor>
        </div>
      </div>
      <div className={styles.heroPhoto} data-home-reveal="">
        <Image src="/images/nicejobs-student-at-desk.jpg" alt="Illustration of a student writing in a notebook beside a desk lamp and a stack of books" fill preload quality={90} sizes="(max-width: 760px) 100vw, (min-width: 1440px) 62.4rem, 78vw"/>
      </div>
      </div>
      <div className={styles.heroFoot} data-home-reveal="">
        <ul className={styles.heroBenefits} aria-label="NICEJOBS benefits">
          {heroBenefits.map(({ label, icon: Icon }) => <li key={label}><Icon aria-hidden="true" size={22} strokeWidth={1.8}/><span>{label}</span></li>)}
        </ul>
      <Anchor className={styles.scrollCue} href="#experience"><span>Scroll to know more</span><ArrowDown size={18}/></Anchor>
      </div>
    </section>

    <section className={styles.experience} id="experience" aria-labelledby="experience-title">
      <div className={styles.experiencePhoto} data-home-reveal="">
        <Image src="/images/nicejobs-how-it-works.png" alt="Two people reviewing a document at a laptop beside a rising bar chart" width={3000} height={2000} quality={90} sizes="(max-width: 760px) 100vw, (min-width: 1440px) 38rem, 50vw"/>
      </div>
      <div className={styles.experienceContent} data-home-reveal="">
        <p className={styles.lightEyebrow}>How NICEJOBS works</p>
        <h2 id="experience-title"><span>Learn.</span> <span>Do.</span><br/><span>Earn.</span> <span className={styles.gradientWord}>Grow.</span></h2>
        <p className={styles.experienceDescription}>Get hands-on experience through real projects, build in-demand skills and unlock your earning potential — all within the MAXPASE Group ecosystem.</p>
        <ul className={styles.experienceBenefits}>
          {experienceBenefits.map(({ title, description, icon: Icon }) => <Card as="li" shadow="none" key={title}><span className={styles.benefitIcon}><Icon aria-hidden="true" size={21} strokeWidth={1.9}/></span><span><strong>{title}</strong><small>{description}</small></span></Card>)}
        </ul>

      <Anchor className={styles.scrollCue} href="#roles"><span>Explore the roles</span><ArrowDown size={18}/></Anchor>
      </div>
    </section>

    <section id="roles" className={styles.roles} aria-labelledby="roles-title">
      <div className={styles.roleCopy}>
        <h2 id="roles-title" className={styles.sectionHeading} data-home-reveal="">What does the work look like?</h2>
        <p className={styles.sectionLead}>Both of these roles start with a conversation. Who you help and what you do next depend on the role you choose.</p>
        <dl className={styles.roleList} data-home-stagger="">
          <div>
            <dt>Academic Advisor</dt>
            <dd>Talk with prospective students about their goals, explain programme options and follow up as they work through admissions. Keep a record so the next conversation picks up where the last one ended.</dd>
          </div>
          <div>
            <dt>Defence Career Mentor</dt>
            <dd>Help aspiring candidates understand preparation programmes and admissions steps. Listen to their questions and follow up on the next step in their preparation.</dd>
          </div>
        </dl>
        {vacancies}
        <Link href={paths.opportunities} className={styles.catalogueLink}>See current openings <ArrowUpRight size={18} aria-hidden="true"/></Link>
      </div>
      <div className={styles.rolePhoto} data-home-reveal="">
        <Image src="/images/nicejobs-role-consultation.png" alt="Two seated people talking face to face, one taking notes" width={1920} height={1280} quality={90} sizes="(max-width: 760px) 100vw, (min-width: 1440px) 36rem, 45vw"/>
      </div>
    </section>

    <section id="workspace" className={styles.workspace} aria-labelledby="workspace-title">
      <div className={styles.workspaceIntro} data-home-reveal="">
        <h2 id="workspace-title" className={styles.sectionHeading}>Inside your workspace</h2>
        <p className={styles.sectionLead}>After you sign in, the workspace follows your progress from application to assignment. Here’s where to find what you need.</p>
      </div>
      <dl className={styles.workspaceTools} data-home-stagger="">
        {workspaceTools.map(({ name, icon: Icon, text }) => (
          <div key={name}>
            <dt><Icon size={26} strokeWidth={1.6} aria-hidden="true"/>{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>

    <section id="questions" className={styles.questions} aria-labelledby="questions-title">
      <div className={styles.questionsIntro} data-home-reveal="">
        <h2 id="questions-title" className={styles.sectionHeading}>Before you apply</h2>
        {/* Reading Side by Pablo Stanley, Open Doodles (opendoodles.com). */}
        <Image className={styles.faqIllustration} src="/images/before-you-apply.png" alt=""
          width={2048} height={1536} sizes="(max-width: 760px) 100px, (max-width: 1150px) 216px, 268px" />
      </div>
      <Faq questions={signupQuestions} />
    </section>

    <section className={styles.invitation} id="invitation" aria-labelledby="invitation-title">
      <div className={styles.invitationArt}>
        <Image className={styles.invitationPhoto} src="/images/nicejobs-next-move.png" alt="Silhouette of a person pushing a boulder uphill against a blue sky" fill quality={90} sizes="(min-width: 1440px) 80rem, 100vw"/>
      </div>
      <div className={styles.invitationContent} data-home-reveal="">
        <h2 id="invitation-title">Make Your<br/>Next <span>Move.</span></h2>
        <p className={styles.invitationDescription}>{signedIn ? "Return to your workspace to see your next step." : "Register with your mobile number and email. After you verify your email, you can listen to the introduction in your preferred language."}</p>
        {action}
        <ul className={styles.closingBenefits}>
          {closingBenefits.map(({ label, icon: Icon }) => <li key={label}><Icon aria-hidden="true" size={25} strokeWidth={1.7}/>{label}</li>)}
        </ul>
      </div>

    </section>

    <ContactSection/>
    </main>

    <LandingFooter paths={paths} signedIn={signedIn} />
  </LandingMotion>;
}
