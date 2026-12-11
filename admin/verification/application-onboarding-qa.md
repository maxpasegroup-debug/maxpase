# Post-signup application and automatic registration approval

10 December 2026

## Participant journey

| Screen | Changes | Verified behavior |
| --- | --- | --- |
| Application profile | Labeled identity and progress, keyboard focus on each question, a review of all six answers with individual Edit actions. | Required age blocked an empty submission. Situation and age survived a draft save and reload. Editing a location returned to the review and preserved the other answers. Consent enabled final submission. |
| Document review | The collapsed policy shows its name, version and review or acceptance status. The action names the policy it accepts. | Keyboard activation opened the document. Each acceptance applied to its own version. The next step appeared after both documents were reviewed. |
| Final acceptance | Outstanding versions have labeled consent controls. Previously accepted versions stay visible with their status. | A missing acceptance blocked submission. Both the partially accepted and already accepted paths reached the next step. |
| Registration status | New completions show a two-minute countdown. Approval makes the dashboard link available and queues the existing confirmation email. | An open browser counted down, retained the deadline on reload and opened the participant dashboard. Historical review, rejection, requests for information, pending email and recorded confirmation were also exercised. |

## Approval behavior

The two-minute period starts when the participant confirms the final acceptance step. The server records when the application enters the automatic-approval state. Dashboard and progress requests check the same deadline as the background worker. The worker also processes overdue registrations on startup. A guarded database transaction records one decision and queues the confirmation. The status directory can filter registrations awaiting automatic approval.

Previously queued or decided manual-review applications keep their existing status and history. Job selection, employment decisions, training completion and payouts use their existing workflows.

## Verification

- The production build passed compilation, TypeScript checking and static generation.
- The full regression suite passed **493 tests in 89 files**.
- The PostgreSQL integration suite passed. It exercised early-access denial, required policy versions, competing acceptance requests, manual decision restrictions, simultaneous approval attempts, confirmation deduplication and legacy manual review.
- With the participant page closed and the worker restarted during the countdown, the final worker recorded approval after **120.2 seconds**. The database held one automatic approval event and one queued confirmation.
- Browser checks covered **360, 768, 1024 and 1440 px** in light and dark mode with reduced motion enabled. The checks sampled text contrast, control labels, keyboard activation, target sizes and horizontal overflow. The approved participant also completed the profile form and reached the opportunity page.
- The server TypeScript check and ESLint on changed TypeScript and TSX files passed.
- Tests used disposable local accounts. External email delivery and manual screen-reader use were outside these checks.

## Changed files

| Area | Files |
| --- | --- |
| Registration screens | [Application page](../../server/views/sites/%5Bsite%5D/signup/about-you/page.tsx), [policy and status page](../../server/views/sites/%5Bsite%5D/signup/complete/page.tsx), [application form](../../client/src/app/app/nicejobs/about-you-form.tsx), [form styles](../../client/src/app/app/nicejobs/about-you.module.css), [countdown](../../client/src/app/app/nicejobs/registration-countdown.tsx), [registration styles](../../client/src/app/app/nicejobs/registration.module.css), [workflow steps](../../client/src/app/sites/jobs-ui/registration-workflow.tsx) |
| Registration processing | [Approval timing and worker](../../server/services/nicejobs/registration-approval.ts), [registration service](../../server/services/nicejobs/registration.ts), [registration access](../../server/services/nicejobs/registration-access.ts), [admin directory](../../server/services/nicejobs/registration-directory.ts), [form submission](../../server/controllers/forms/registration.ts), [HTTP handler](../../server/routes/registration.ts), [application startup](../../server/index.ts), [development API startup](../../server/dev.ts) |
| Regression coverage | [Signup screens](../../client/tests/nicejobs-signup-entry.test.ts), [gateway access](../../server/tests/nicejobs-admin-gateway.test.ts), [PostgreSQL checks](../../server/scripts/test-postgres.ts), [registration integration checks](../../server/scripts/test-registration-workflow.ts) |
| Documentation | [Registration behavior](../../README.md#participant-registration), [coverage checklist](theme-coverage.md), [this report](application-onboarding-qa.md) |

The subsequent [earning-plan QA report](earning-plan-qa.md) covers the opportunity introduction, earning preferences, plan review and confirmation.
