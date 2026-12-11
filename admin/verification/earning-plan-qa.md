# Participant earning-plan QA

10 December 2026

This batch follows participant profile completion. It uses the existing NiceJobs account shell, buttons, disclosures and feedback in light and dark mode.

| Screen | Change and verified behavior |
| --- | --- |
| Opportunity introduction | The two programme roles and application conditions appear together. The header links to the signed-in workspace. “Set earning goal” saves progress and opens the next step. |
| Earning goal | The participant sets a monthly rupee target, a reason and daily minutes. A rejected save kept all three answers. Saving valid answers opened the review, and editing the goal reopened the saved values. |
| Plan review | The monthly target and daily time appear together, followed by the participant’s reason and first steps. A participant with an accepted offer can expand the terms, inspect all 30 days and save that opportunity’s plan. An unavailable reference shows a notice and leaves the personal plan available. A retry keeps a valid opportunity selection. |
| Plan confirmation | Both save paths reached the confirmation. “Go to Today” opened the participant gateway. |

## Verification

Chrome exercised six screen states at **360, 768, 1024 and 1440 px** in both appearances, with reduced motion enabled. All **48 combinations** passed the horizontal overflow, visible control size, field label and sampled text contrast checks. Keyboard checks covered form submission, editing, terms, daily activities and navigation. The target buttons adjusted the amount by ₹1,000, the form rejected a four-minute daily commitment, and the submit button disabled during a delayed save. Opening each of the four URLs after signing out returned to sign-in. The journeys used a disposable participant and a local PostgreSQL database. [Mobile plan review](earning-plan-review-360.png)

The production build passed compilation, TypeScript checks and page generation. ESLint passed on the changed TypeScript and TSX files. The regression suite passed **501 tests across 89 files**, including a new case covering the selected opportunity after a retry. Manual screen-reader testing remains open.

## Changed files

| Area | Files |
| --- | --- |
| Planning routes | [Opportunity introduction](../../server/views/sites/%5Bsite%5D/signup/next/page.tsx), [earning goal](../../server/views/sites/%5Bsite%5D/signup/next-stage/page.tsx), [plan review](../../server/views/sites/%5Bsite%5D/signup/target-complete/page.tsx), [confirmation](../../server/views/sites/%5Bsite%5D/signup/plan-complete/page.tsx) |
| Presentation | [Planning styles](../../client/src/app/sites/%5Bsite%5D/signup/earning-plan.module.css), [account shell](../../client/src/app/sites/jobs-ui/auth-shell.tsx), [shell styles](../../client/src/app/sites/jobs-ui/auth.module.css), [earning-goal form](../../client/src/app/app/nicejobs/monthly-target-form.tsx), [form styles](../../client/src/app/app/nicejobs/monthly-target.module.css). The shared planning stylesheet replaces `opportunity-ecosystem.module.css` and `initial-earning-plan.module.css`. |
| Retry and regression | [Plan form redirect](../../server/controllers/forms/initial-earning-plan.ts), [planning flow tests](../../server/tests/nicejobs-about-you-save.test.ts) |
| Verification | [Coverage checklist](theme-coverage.md), [previous batch handoff](application-onboarding-qa.md), this report and the mobile screenshot |

The participant’s Today, My Journey and My Missions screens still have partial coverage.
