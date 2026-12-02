import Link from "next/link";
import { airaPublicLegal, airaPublicLegalLinks } from "@/server/portals/aira-public-legal";
import styles from "./public-legal.module.css";

export type AiraLegalPageKind = "terms" | "privacy" | "refund-policy" | "contact" | "grievance";

const pageTitles: Record<AiraLegalPageKind, string> = {
  terms: "Terms of Use",
  privacy: "Privacy Policy",
  "refund-policy": "Refund & Cancellation Policy",
  contact: "Contact AIRA Skill City",
  grievance: "Grievance Redressal",
};

function CompanyNotice() {
  if (airaPublicLegal.legalEntityName) return <aside className={styles.notice}><strong>Legal entity:</strong> {airaPublicLegal.legalEntityName}</aside>;
  return <aside className={styles.notice}>
    <strong>Company identity confirmation in progress.</strong> This website uses “AIRA Skill City” as its public service name. The registered legal name is being checked against the Certificate of Incorporation and is not stated here as final.
  </aside>;
}

function ContactDetails() {
  return <ul className={styles.contact}>
    <li><strong>Email:</strong> <a href={`mailto:${airaPublicLegal.email}`}>{airaPublicLegal.email}</a></li>
    <li><strong>Phone:</strong> <a href={`tel:${airaPublicLegal.phone.replaceAll(" ", "")}`}>{airaPublicLegal.phone}</a></li>
    <li><strong>Office:</strong> <address>{airaPublicLegal.registeredOffice}</address></li>
    <li><strong>Website:</strong> <a href={airaPublicLegal.website}>{airaPublicLegal.website}</a></li>
  </ul>;
}

function AiraPrivacyPolicy({ home }: { home: string }) {
  const legalHref = (path: string) => home === "/" ? path : `${home}${path}`;
  return <>
    <p>Last updated: 2 December 2026</p>
    <h2>1. Introduction and Scope</h2>
    <p>AIRA Skill City respects your privacy and handles personal information responsibly. This policy explains how information is collected, used, stored, protected and shared through our websites, educational programmes, applications, digital advertising, social media and communication channels. It covers AIRA Skill City, AIRA Startup Skool and educational verticals operated by the same company. Separately incorporated companies, independent partners and third-party platforms may have their own notices. A programme or platform may provide an additional notice for different processing.</p>

    <h2>2. Company Identity</h2>
    <p>AIRA Skill City is the public service name. The registered legal name is still being checked against the Certificate of Incorporation and will be updated after verification. The identity notice above remains in effect.</p>

    <h2>3. Information We Collect</h2>
    <p>Depending on the service you use and the information you provide, we may process:</p>
    <ul>
      <li><strong>Contact details:</strong> name, mobile and WhatsApp numbers, email, state, district, city, country, preferred language and communication preferences.</li>
      <li><strong>Education and interests:</strong> qualifications, profession, experience, programme and business interests, eligibility responses, application details including date of birth where requested, and preferred start date where requested.</li>
      <li><strong>Account and participation:</strong> registration and verification status, participation, learning progress, mentorship, counselling, support requests and correspondence.</li>
      <li><strong>Transactions:</strong> payment status, transaction references, amounts, fees, invoices, refunds and cancellations where applicable. Payment instrument details are handled by the relevant payment provider.</li>
      <li><strong>Technical information:</strong> information reasonably needed to operate and secure a service or resolve a problem.</li>
    </ul>
    <p>We do not request passwords, card PINs, banking OTPs or unnecessary sensitive identity information through advertising lead forms. Do not send Aadhaar or other sensitive identity documents unless a specific authorized process asks for them.</p>

    <h2>4. Sources of Personal Information</h2>
    <p>Information may come from company-operated websites and applications, programme forms, counselling, telephone calls, email, authorized educational events, Facebook or Instagram advertisements and messages, Meta Lead Ads or Instant Forms, WhatsApp and WhatsApp Business, and other authorized enquiry channels. A third-party platform may also process information under its own privacy policy when you use it. Listing a channel here does not mean that every channel is currently integrated with our systems.</p>

    <h2>5. Digital Advertising and Lead Generation</h2>
    <p>For AIRA Startup Skool and other company-operated educational verticals, we may receive the name, contact details, professional information, programme preferences and eligibility answers you choose to submit through Facebook, Instagram, Meta lead forms, WhatsApp or our websites. Authorized admissions staff may use them to answer enquiries, assess preliminary eligibility, arrange counselling, explain programme information and written fee terms, process applications and follow up on your expressed interest.</p>
    <p>Where a campaign is operated, we may measure its effectiveness using information available from that channel. We do not represent a lead form or enquiry as admission, employment, a financial return or programme acceptance. Lead information is not sold or used for unrelated purposes inconsistent with the collection notice. Contact us to stop promotional follow-up or request deletion, subject to applicable retention requirements.</p>

    <h2>6. Purpose of Processing</h2>
    <p>We may use information to respond to requests, assess programme eligibility, provide admission counselling, manage applications and accounts, deliver learning and mentorship, administer payments where applicable, provide support, handle grievances, improve services, measure advertising performance where implemented, prevent fraud and meet legal obligations. Where consent is required, the relevant collection process must obtain it.</p>

    <h2>7. Communication Through Phone, WhatsApp and Email</h2>
    <p>With the appropriate permission, authorized representatives may respond through telephone, WhatsApp, SMS, email, Facebook Messenger or Instagram Direct Messages. Messages may concern enquiries, programme details, eligibility, counselling, applications, payments or relevant programme updates. Promotional communication depends on applicable consent requirements and your preferences. An enquiry is not unlimited consent for unrelated marketing. You may opt out of promotional messages; necessary service communications may continue where appropriate.</p>

    <h2>8. WhatsApp Business and Communication Providers</h2>
    <p>We may use WhatsApp Business or, if separately configured, the WhatsApp Business Platform and authorized providers for enquiries and programme communication. These channels may process your name, number, message content, history and enquiry status under their own terms. WhatsApp messaging is subject to applicable opt-in and opt-out requirements. We will not ask for banking passwords, payment PINs or authentication OTPs in WhatsApp conversations. This section does not claim that a WhatsApp Business API integration is active.</p>

    <h2>9. Admission CRM and Lead Management</h2>
    <p>Enquiries and applications may be recorded in authorized admission and CRM tools. Records may include contact information, enquiry source, campaign reference, programme interest, professional details, counselling and application status, communication history and admission outcome. Only staff with an assigned operational need should access the relevant records, including authorized admission officers, academic advisors, counsellors and administrators.</p>

    <h2>10. Advertising Analytics and Conversion Tracking</h2>
    <p>Campaign tracking parameters, advertising attribution, CRM conversion feedback or website analytics may be used where actually implemented and permitted. Measurement could concern advertisement interactions, website activity, enquiry or application events and relevant conversion status. Meta Pixel, Meta Conversions API, advertising audience matching and similar technologies are possible future methods; this policy does not assert they are currently active. Any future use of eligible first-party information to create or exclude advertising audiences, or sharing of limited protected or hashed contact identifiers for matching, must follow applicable notices, consent requirements and platform terms. Hashed personal information is not automatically anonymous.</p>
    <p>We will not intentionally send confidential counselling notes, sensitive identity documents, health information, financial credentials or detailed application narratives to advertising platforms. Technologies requiring consent must have an appropriate consent mechanism before activation. The first-party aggregate measurement described below is the only public landing-page measurement verified in the present application.</p>

    <h2>11. Cookies and Website Technologies</h2>
    <p>Account areas use necessary session cookies for authentication and security. The public AIRA landing page records aggregate counts when the journey opens, someone skips to brand choices, reaches the brand portals or selects a brand. These event totals help improve the page; they are not unique-visitor counts. This measurement does not set analytics cookies or retain visitor identifiers, IP addresses, referrers or browser fingerprints. Ordinary request and security information may separately be processed to operate and protect the service. Non-essential analytics or advertising technologies would require the applicable notice and choices before use.</p>

    <h2>12. Sharing of Information</h2>
    <p>Where necessary for the described purposes, information may be accessible to authorized admission and programme teams and service providers for hosting, cloud infrastructure, CRM, communications, payments, or advertising and analytics if activated. Professional advisers or public authorities may receive information where legitimately required. Access and sharing should be limited to the relevant purpose and applicable safeguards. Related companies do not automatically receive personal information merely because they belong to the same business group.</p>

    <h2>13. Third-Party Services</h2>
    <p>Our services may link to or use third-party platforms such as Meta, Facebook, Instagram, WhatsApp, payment gateways and cloud providers. They may independently process information under their own privacy policies and terms. Review those notices when using their services.</p>

    <h2>14. Payments and Financial Information</h2>
    <p>Where payments are supported, an authorized provider may process payment instrument details. We may receive payment confirmation, amounts, transaction references and invoice records. Do not give representatives card PINs, banking passwords, full payment credentials or authentication codes. If an independent provider later offers financing or EMI, its own privacy terms and eligibility decisions apply; no financing arrangement is implied by this notice.</p>

    <h2>15. Data Retention</h2>
    <p>Retention depends on the purpose and applicable legal or operational requirements. Enquiries, applications, participation, transactions, support, security and dispute records may require different periods. No fixed deletion schedule is represented here. When information is no longer reasonably required, it should be deleted, anonymized or otherwise handled under an approved procedure and applicable law. Contact us about retention of a specific record or to request eligible deletion.</p>

    <h2>16. Information Security</h2>
    <p>Access restrictions, authentication, employee authorization controls, secure communication and other appropriate technical and organizational measures are used according to the service and information involved. No online service guarantees absolute security, and this notice makes no certification claim. Qualifying personal-data breaches will be handled under applicable notification requirements and procedures.</p>

    <h2>17. Your Privacy Rights and Choices</h2>
    <p>Subject to applicable law, you may ask about processing, request access or correction, seek erasure of eligible data, withdraw consent, change communication preferences, stop promotional contact or raise a grievance. We may need to verify your identity. Some records may need to be retained for legal, contractual, security or other permitted reasons. Withdrawal does not invalidate processing lawfully completed earlier.</p>

    <h2>18. Consent Withdrawal and Marketing Opt-Out</h2>
    <p>To withdraw applicable consent or stop promotional messages, email <a href={`mailto:${airaPublicLegal.email}?subject=Privacy%20Request`}>{airaPublicLegal.email}</a>, reply through an existing communication channel, or use an available unsubscribe or preference mechanism. Include enough information to identify the relevant enquiry or account, without sending unnecessary sensitive details. Requests are handled according to applicable requirements.</p>

    <h2>19. Children and Minors</h2>
    <p>Some educational services may involve learners under 18. The current public AIRA Startup Skool application does not have a separate guardian-consent step. If you are applying for a minor, contact admissions before submitting the minor’s details so that any required authorization can be addressed. Parents and guardians should review any programme-specific notice. We will not knowingly use children’s personal information for behavioural monitoring or targeted advertising where prohibited by law. Adult-oriented programmes may have separate eligibility requirements. Contact us if you believe a child’s information was submitted without appropriate authorization.</p>

    <h2>20. International Processing</h2>
    <p>Some authorized technology providers may process information outside India. Where this occurs, applicable data-protection requirements, transfer restrictions and safeguards must be followed. This policy does not assert a specific transfer arrangement for every provider.</p>

    <h2>21. Applicable Data Protection Requirements</h2>
    <p>We aim to handle personal information in accordance with applicable Indian privacy and data-protection requirements, including provisions of the Digital Personal Data Protection Act, 2023 and related rules as they become applicable. Relevant communication and advertising-platform requirements also apply. This notice is not a claim of independent legal certification.</p>

    <h2>22. Changes to This Privacy Policy</h2>
    <p>We may update this policy when services, technology, processing or legal requirements change. The revised version will be published at this Privacy Policy URL with its actual last-updated date. Material changes will be communicated and further consent obtained where required.</p>

    <h2>23. Privacy Requests and Grievance Redressal</h2>
    <p>For privacy questions, corrections, consent withdrawal, deletion requests or complaints, email <a href={`mailto:${airaPublicLegal.email}?subject=Privacy%20Request`}>{airaPublicLegal.email}</a> with “Privacy Request” in the subject, or use the <Link href={legalHref("/grievance")}>grievance procedure</Link>. Include enough information to identify the record without disclosing unnecessary sensitive information.</p>

    <h2>24. Company Contact Information</h2>
    <p>AIRA Skill City’s contact details are listed below. The registered legal name remains subject to the identity verification notice above.</p>
    <ContactDetails />

    <h2>25. Related Policies</h2>
    <ul>{airaPublicLegalLinks.map(link => <li key={link.href}><Link href={legalHref(link.href)}>{link.label}</Link></li>)}</ul>
  </>;
}

function Body({ kind, home }: { kind: AiraLegalPageKind; home: string }) {
  const legalHref = (path: string) => home === "/" ? path : `${home}${path}`;
  if (kind === "terms") return <>
    <p>These terms describe use of the AIRA Skill City public website and the general conditions for enquiries about its learning, education, professional training and related services. A programme, service proposal, enrolment or other written agreement may have additional terms. Read those terms before registering, accepting an offer or paying.</p>
    <h2>Website and enquiries</h2><p>Use the website lawfully and provide accurate information when contacting us, registering or applying. Do not impersonate another person, disrupt the website, misuse another person’s information or submit information you are not authorized to share. Sending an enquiry or application does not itself create a contract, admission or employment relationship.</p>
    <h2>Programmes, eligibility and admission</h2><p>Programme content, eligibility, availability, dates, delivery method and admission decisions may vary by programme. Any admission is subject to the applicable published criteria and confirmation from the programme team. Website content alone does not guarantee admission, examination results, employment, income or another outcome.</p>
    <h2>Fees, taxes and payment</h2><p>Any applicable fee, tax, payment schedule, instalment terms and payment method will be shown in the programme’s written offer, checkout or other terms before payment is requested. A quotation or enquiry is not a payment instruction. Do not pay unless you have received the applicable service and cancellation terms.</p>
    <h2>Changes and cancellations</h2><p>Programmes may be rescheduled, changed or withdrawn where reasonably necessary. Any effect on a participant’s payment or enrolment will be handled under that programme’s written terms and the applicable law. See the <Link href={legalHref("/refund-policy")}>Refund &amp; Cancellation Policy</Link>; programme-specific written terms control where they provide details for that purchase.</p>
    <h2>Content and intellectual property</h2><p>Unless a page or written agreement says otherwise, website text, visual design, course materials and marks are owned by or licensed to their respective rights holders. You may use materials for personal learning only as permitted by the relevant programme terms. Do not copy, publish, sell or redistribute protected materials without permission.</p>
    <h2>Third-party services</h2><p>The website may link to third-party websites or use service providers. Their own terms and privacy notices apply to their services. A link does not mean AIRA Skill City controls or endorses every third-party service.</p>
    <h2>Disclaimers and liability</h2><p>We aim to keep information useful and current, but website material may change and is not a substitute for programme-specific written terms. Nothing in these terms excludes a right or liability that cannot be excluded under applicable law. Any permitted limitation of liability must be read subject to those mandatory rights.</p>
    <h2>Governing law and questions</h2><p>These terms are intended to be governed by the laws of India, subject to applicable law and the jurisdiction of competent courts. This governing-law and jurisdiction wording requires legal review before final adoption. Contact us with questions or use the <Link href={legalHref("/grievance")}>grievance procedure</Link>.</p>
  </>;

  if (kind === "privacy") return <AiraPrivacyPolicy home={home} />;

  if (kind === "refund-policy") return <>
    <div className={styles.notice}><strong>Programme refund terms require confirmation.</strong> No universal refund period, processing deadline or no-refund rule is established by this page. Obtain the specific written terms before making a payment.</div>
    <h2>Before you pay</h2><p>Each programme or service must disclose its fee, applicable taxes, cancellation conditions, refund eligibility and any calculation method before payment. Those programme-specific written terms apply to that purchase and should be retained with your receipt.</p>
    <h2>Cancellation and refund requests</h2><p>Send a written request to <a href={`mailto:${airaPublicLegal.email}?subject=Cancellation%20or%20refund%20request`}>{airaPublicLegal.email}</a>. Include your name, programme or service, registered email or phone, payment date, transaction reference, amount and a short description of the request. Do not include full card details or account credentials.</p>
    <h2>Duplicate, failed or unrecognized transactions</h2><p>Contact us with the transaction reference and available payment confirmation. We will review the transaction against our records and the applicable payment provider process. A pending or failed payment may be subject to the bank or payment provider’s processing rules.</p>
    <h2>Instalments and programme changes</h2><p>Instalment obligations, cancellation charges, refunds for a programme change, postponement or cancellation, and any refund calculation must be stated in the applicable programme terms. No such amount or deadline is implied by this general page.</p>
    <h2>Review status</h2><p>Founder and CA/legal confirmation is required for programme-specific eligibility, deductions or charges, refund calculations and processing timelines before this policy can be treated as the company’s final payment policy.</p>
  </>;

  if (kind === "contact") return <>
    <p>Use the contact details below for company enquiries, programme questions, customer support, privacy requests and payment support. Please include the relevant programme or invoice reference when one exists. Do not send passwords, PINs or full card details.</p>
    <ContactDetails />
    <h2>Contact form</h2><p>This page uses email and telephone links rather than an online form. This keeps enquiries within the existing supported contact channels.</p>
  </>;

  return <>
    <p>We welcome complaints about our services, programmes, website, privacy practices or payments. You can submit a grievance by email or telephone using the official details below.</p>
    <h2>What to include</h2><p>Describe the issue, the relevant programme or service, the date, and what resolution you are seeking. Include a contact method and a transaction or application reference if relevant. Share only the information needed to investigate; do not send passwords, PINs or full payment credentials.</p>
    <h2>What happens next</h2><p>We will review the grievance and use the contact details provided to acknowledge or request information where appropriate. No acknowledgement or resolution timeline is published until an authorized company policy is confirmed. If you are dissatisfied with the response, reply to the same thread and mark it “Escalation”.</p>
    <h2>Privacy grievances</h2><p>For a privacy complaint, include “Privacy grievance” in the subject. We may need to verify identity before discussing or changing personal information.</p>
    <h2>Authorized grievance officer</h2><p>An authorized grievance officer’s name and designation have not been supplied for publication. The company must confirm whether to designate one and provide approved details before this page can name that role.</p>
    <ContactDetails />
  </>;
}

export function AiraPublicLegalPage({ kind, home = "/" }: { kind: AiraLegalPageKind; home?: string }) {
  return <main className={styles.page}>
    <header className={styles.top}><Link className={styles.brand} href={home}>AIRA SKILL CITY</Link><Link className={styles.back} href={home}>Back to website</Link></header>
    <article className={styles.article}>
      <p className={styles.eyebrow}>AIRA SKILL CITY · PUBLIC INFORMATION</p>
      <h1>{pageTitles[kind]}</h1>
      <CompanyNotice />
      <Body kind={kind} home={home} />
      <h2>Company contact details</h2><ContactDetails />
      <div className={styles.related}><h2>Related pages</h2><nav aria-label="Legal and contact pages">{airaPublicLegalLinks.map(link => <Link key={link.href} href={home === "/" ? link.href : `${home}${link.href}`}>{link.label}</Link>)}</nav></div>
    </article>
  </main>;
}
