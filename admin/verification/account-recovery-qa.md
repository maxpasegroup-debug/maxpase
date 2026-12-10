# Account recovery and phone activation QA

10 December 2026 · Participant account workflows

| Screen | Result |
| --- | --- |
| Reset your PIN | An eligible participant requested a code, corrected a PIN mismatch, retried an invalid code with the form values preserved and changed their PIN. With the test database offline, the request showed the reported recovery error, retained the email address and enabled retry. [Mobile error screenshot](account-recovery-error-360.png) |
| Reset your password | A legacy participant requested a code, restarted on the same screen, corrected a password mismatch and completed the reset. The confirmation field exposes its error to assistive technology. |
| Activate phone sign-in | A legacy participant signed in with their password and email code, set their mobile number and PIN, and returned to sign-in. Restarting the code step kept the participant on phone activation. |

Changing steps moves keyboard focus to the new heading. Code fields include the expiry instructions in their accessible description. Recovery navigation uses the existing account theme and touch-target token.

## Browser and accessibility checks

Chrome exercised 11 screen states at 360, 768, 1024 and 1440px in both existing themes. All 88 combinations passed. The checks sampled labels, text contrast of at least 4.5 to 1, 44px interactive targets and horizontal overflow with reduced motion enabled. Keyboard checks covered header navigation and visible focus, restart, submission, step-heading focus and the PIN visibility toggle. Automated checks covered accessible names and descriptions. A manual screen-reader pass remains open.

The browser submitted genuine server actions against an isolated PostgreSQL database. A database check confirmed all three codes were consumed, the old password stopped matching and activation closed the legacy session. A local mail transport captured messages for disposable accounts, and the browser used the generated codes. Delivery through an external provider to a real mailbox remains unverified.

## Build and regression results

The production build passed compilation, TypeScript checking and static page generation. The full Vitest suite passed 475 tests in 87 files, including six focused recovery tests. ESLint passed on all edited TypeScript and TSX files.

## Changed files

| Area | Files |
| --- | --- |
| Account screens | [PIN recovery](../../client/src/app/sites/%5Bsite%5D/phone-auth-form.tsx), [legacy sign-in and password recovery](../../client/src/app/sites/%5Bsite%5D/email-auth-form.tsx), [phone activation](../../client/src/app/sites/%5Bsite%5D/activate-pin-form.tsx) |
| Shared controls | [Account layout](../../client/src/app/sites/jobs-ui/account-layout.tsx), [account form submission and restart](../../client/src/app/sites/jobs-ui/account-submission.ts), [email code fields](../../client/src/app/sites/jobs-ui/email-code-fields.tsx), [password field](../../client/src/app/sites/jobs-ui/password-field.tsx), [account styles](../../client/src/app/sites/jobs-ui/account.module.css) |
| Tests and verification | [Recovery screen tests](../../client/tests/account-recovery-screens.test.ts), [coverage checklist](theme-coverage.md), [mobile error screenshot](account-recovery-error-360.png), [this report](account-recovery-qa.md) |
