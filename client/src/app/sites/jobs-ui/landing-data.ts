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
  { question: "Can I listen to the introduction in my language?", answer: "After you register and verify your email, choose a language for the introduction. NICEJOBS has introductions in English, Malayalam, Tamil, Hindi and Kannada." },
  { question: "What should I check before applying?", answer: "Read the opportunity description and its published terms. Check the employer, responsibilities, eligibility and how incentives are calculated before you submit your application." },
  { question: "How do I return to my application?", answer: "Choose Sign In and enter the mobile number and PIN for your NICEJOBS account. Your workspace shows the next step available to you." }
] as const;
