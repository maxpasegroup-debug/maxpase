export type LandingOpportunity = { id: string; title: string; employer: string; areas: string[] };

export const jobsContact = {
  email: "hello@airaskillcity.com",
  phone: { label: "+91 90748 18881", href: "tel:+919074818881" }
};

export function opportunityPreview(availability: "ready" | "unavailable", opportunities: LandingOpportunity[]) {
  if (availability === "unavailable") return { state: "unavailable" as const, opportunities: [] };
  if (!opportunities.length) return { state: "empty" as const, opportunities: [] };
  return { state: "published" as const, opportunities };
}

export const signupQuestions = [
  { question: "Does it cost anything to participate?", answer: "Participation in NICEJOBS is free. Each published opportunity sets out its own eligibility requirements, responsibilities and incentive terms." },
  { question: "Can I listen to the introduction in my language?", answer: "Choose from the available recordings before you register, or skip ahead to create your account." },
  { question: "How do I start a job?", answer: "Open an unlocked level to see the job details, responsibilities and incentives. Start its lessons and access My Leads and Marketing Kit from the same page." },
  { question: "How do I continue learning?", answer: "Sign in with your mobile number and PIN, then open your job in Your Levels to continue its lessons." }
] as const;
