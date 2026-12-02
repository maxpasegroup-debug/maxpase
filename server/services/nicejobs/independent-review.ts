export function independentReviewer(personId: string | null | undefined, ...interestedPersons: (string | null | undefined)[]) {
  return !!personId && !interestedPersons.includes(personId);
}

export function independentAdmissionReviewer(verifier: string | null | undefined, recorder: string | null | undefined, beneficiary: string | null | undefined) {
  return !!recorder && !!beneficiary && independentReviewer(verifier, recorder, beneficiary);
}
