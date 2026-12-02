export function developmentPinSignup() {
  return process.env.NODE_ENV === "development" && process.env.NICEJOBS_DEV_SKIP_EMAIL_OTP === "true";
}

export function developmentApplicant(metadata: string | null | undefined) {
  if (!metadata || !developmentPinSignup()) return false;
  const person = JSON.parse(metadata);
  return person.authenticationRealm === "jobs" && person.identitySource === "SELF_REGISTRATION" && person.developmentPinSignup === true;
}
