# Signup, email verification and PIN setup QA

10 December 2026 · Participant registration

| Screen | What changed and what passed |
| --- | --- |
| Signup | The mobile-number step shows the current progress marker. Returning to the previous step keeps the name, mobile number, email and acknowledgement. After the server creates an account, the form opens the verification page directly. Previously, a page refresh at that point could send the applicant back to the introduction. |
| Verify email | Code entry, resend and change-email controls expose their selected state. Instructions follow the selected form. Rejected submissions keep the applicant’s input and show the error beside the relevant form. A reload after a resend accepts the replacement code with the registered email address. |
| Initial PIN and terms | Enter advances from matching six-digit PINs to terms. Back keeps the PINs and consent selection. Policy links and checkboxes have larger touch targets, and keyboard focus moves to the new heading. [360px dark-mode screenshot](registration-terms-360.png) |

## Browser verification

Chrome used the introduction’s Skip action, the signup form, the existing email and PIN services and an isolated PostgreSQL database. Successful journeys ended on the authenticated application at `/sites/jobs/signup/about-you`.

| Journey | Checks |
| --- | --- |
| Email code and email link | Two fresh accounts completed registration independently. An incorrect code preserved the entered value and produced an inline error. Opening PIN setup without a session returned to email verification. |
| Change email | Submitting the same address produced an error and kept the field value. A change to a new address succeeded, and the new address received the code used to complete registration. |
| Delivery failure and resend | The test mail transport failed the first delivery. The form opened on resend, displayed the failure and preserved the phone and email during the existing cooldown. Resending succeeded after the cooldown. The replacement code worked after reloading the page. |
| Local PIN signup | The development signup flow completed with the email step, PIN and terms. For an existing contact, the form requested the original PIN, showed an error for an incorrect PIN and allowed sign-in with the original one. |
| Accessibility and layout | Checked 17 distinct screen states at 360, 768, 1024 and 1440px in light and dark themes with reduced motion enabled. Checks covered horizontal overflow, field labels, sampled text contrast of 4.5 to 1, sampled 44px touch targets, the consent control’s outline and keyboard operation. |

The mail transport captured messages locally for disposable accounts. External mailbox delivery and manual screen-reader testing remain open. Database checks covered email verification and consumed challenges for the email flows, saved PINs, versioned legal acceptance and active sessions.

## Build and tests

The production build passed compilation, TypeScript checking and static page generation. ESLint passed on the changed TypeScript and TSX files. The full regression suite passed 490 tests across 89 files. The 15 focused registration tests cover step markers, PIN submission, verification options, validation responses and the signup-to-verification handoff on both site URL formats.

## Changed files

| Area | Files |
| --- | --- |
| Registration screens | [Signup form](../../client/src/app/sites/%5Bsite%5D/signup/phone-form.tsx), [email verification form](../../client/src/app/sites/%5Bsite%5D/verify-email-form.tsx), [PIN, terms and existing-contact sign-in](../../client/src/app/sites/%5Bsite%5D/signup/setup-pin/setup-pin-form.tsx) |
| Shared presentation | [Signup progress](../../client/src/app/sites/%5Bsite%5D/signup/signup-progress.tsx), [account layout and focus](../../client/src/app/sites/jobs-ui/account-layout.tsx), [account styles](../../client/src/app/sites/jobs-ui/account.module.css) |
| Navigation | [Signup form action](../../server/view-actions/portal.ts), [verification route](../../server/views/sites/%5Bsite%5D/verify-email/page.tsx) |
| Tests | [Screen regressions](../../client/tests/registration-account-screens.test.ts), [verification handoff and reload tests](../../server/tests/registration-verification-handoff.test.ts) |
| Verification | [Coverage checklist](theme-coverage.md), [mobile terms screenshot](registration-terms-360.png), [this report](registration-account-qa.md) |

The participant application and onboarding pages following initial account setup remain in the broader QA checklist.
