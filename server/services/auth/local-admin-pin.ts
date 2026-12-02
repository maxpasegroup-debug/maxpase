import { localHost } from "../portals/sites";

export function isLocalPinAdmin(userId: string | null | undefined, personMetadata: string | null | undefined) {
  if (process.env.NODE_ENV !== "development" || !userId || userId !== process.env.NICEJOBS_LOCAL_PIN_ADMIN_ID || !personMetadata) return false;
  const origin = URL.parse(process.env.APP_ORIGIN ?? "");
  const database = URL.parse(process.env.NICEJOBS_POSTGRES_URL ?? process.env.DATABASE_URL ?? "");
  if (!origin || origin.protocol !== "http:" || origin.origin !== process.env.APP_ORIGIN || !localHost(origin.host)) return false;
  if (!database || !["postgres:", "postgresql:"].includes(database.protocol) || !localHost(database.host) ||
      ["host", "hostaddr", "service"].some(key => database.searchParams.has(key))) return false;
  try {
    const person = JSON.parse(personMetadata);
    return person?.authenticationRealm === "jobs" && person.identitySource === "HR_APPOINTMENT" &&
      person.staffOnboarding === "ACTIVE" && person.staffVerificationMethod === "LOCAL_PIN";
  } catch {
    return false;
  }
}
