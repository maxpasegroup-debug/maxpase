# Sign-in and staff activation

11 December 2026

| Screen | Change |
| --- | --- |
| Participant sign-in | PIN recovery is beside the field. Form errors link to support. Registration and email verification are grouped below the form. |
| Admin sign-in | The shared form follows the same keyboard order and labels the pending sign-in action. |
| Staff activation by email | The form groups the two PIN fields, retains input after a validation error and focuses the sign-in link after activation. |
| Director activation by email and mobile | The progress indicator follows verified steps. Invited directors can correct an invalid email code, retry a failed mobile delivery and enter a replacement code without retyping their PIN. |

## Verification

| Check | Result |
| --- | --- |
| Full Vitest suite | 524 tests passed in 95 files. |
| Activation feedback | Three regression tests cover an incorrect email code, a mobile delivery failure after email verification, and resend handling for both cooldown and failed replacement delivery. |
| Text contrast | 32 browser samples across four screens in light and dark mode. The lowest measured ratio was 4.97:1. |
| Production build | Passed after the keyboard-order adjustment, including compilation, TypeScript and route generation. |
| Static checks | Project-wide ESLint and TypeScript passed. Git found no whitespace errors. |
| Participant sign-in in Chrome | Required fields, keyboard access to the PIN toggle and recovery link, pending submission, incorrect PIN, retained mobile number, deactivated and suspended messages, support link and successful sign-in passed. |
| Staff activation by email in Chrome | PIN mismatch blocked submission. After an incorrect email code, the PIN was retained. A valid code activated the invitation and moved focus to the admin sign-in link. |
| Director activation in Chrome | An incorrect email code kept the director on the email step. After email verification, a simulated SMS failure exposed the retry action. The successful resend focused and cleared the code field, preserved the PIN and completed activation with the newest code. |
| Responsive layout | All 32 combinations passed in Chrome at 360, 768, 1024 and 1440px in both themes. Each screen fit horizontally, visible inputs had accessible names and visible links and buttons measured at least 44px in both dimensions. |
| Authenticated admin workspace entry | The newly activated administrator signed in with their mobile number and PIN. Chrome reached the authenticated workspace and displayed Overview. |

The browser workflows used disposable local PostgreSQL records and simulated email and SMS delivery. They exercised the application’s normal form handlers. Live provider delivery and manual screen-reader testing remain outside these results.

## Changed files

- [Shared sign-in form](../../client/src/app/sites/%5Bsite%5D/phone-auth-form.tsx)
- [PIN field](../../client/src/app/sites/jobs-ui/pin-field.tsx)
- [Account styles](../../client/src/app/sites/jobs-ui/account.module.css)
- [Staff and director activation form](../../client/src/app/sites/%5Bsite%5D/activate/jobs-director-form.tsx)
- [Activation form actions](../../server/controllers/forms/director-activation.ts)
- [Director invitation service](../../server/services/auth/nicejobs-director-invite.ts)
- [Activation feedback tests](../../server/tests/nicejobs-director-activation-feedback.test.ts)
- [Theme coverage checklist](theme-coverage.md) and this report
