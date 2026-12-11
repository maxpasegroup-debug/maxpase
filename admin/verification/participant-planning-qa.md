# My Earning Plan, 30-Day Progress and Monthly Review

11 December 2026 · Participant workspace

| Screen | What changed | Verified participant action |
| --- | --- | --- |
| My Earning Plan | The current and next month sit beside the page title. The target, posted earnings and remaining amount appear together when records are available. Participants can edit the target in place and see the policy behind the admissions estimate. | Saved a next-month target, saw the updated amount immediately, reloaded it and opened the 30-day projection by keyboard. Saved a personal goal and verified its next step after reload. [Mobile plan](participant-planning-360.png) |
| 30-Day Progress | A 30-day summary leads into the calendar and selected day’s activity. Each date has a full accessible name. Previous and next day controls stay within the reporting window. | Selected the previous day, returned to today and opened the selected month’s review. The populated demo also opened a specific admission from its activity entry. [Desktop calendar with demo activity](participant-progress-1440.png) |
| Monthly Review | The selected month, recorded target and available results appear first. Earnings links retain the selected month. Next-month planning and current-target editing have separate labels. | Opened a prior year and month by keyboard, checked an absent historical target and followed the link into next month’s plan. In the demo, used the rate calculator, filtered transactions, cancelled a month rollover, then confirmed it and saw the additional history entry. [Desktop review with demo figures](participant-monthly-review-1440.png) |

## Browser and accessibility checks

| Environment | States exercised in Chrome | Passed |
| --- | --- | ---: |
| Signed-in participant with isolated PostgreSQL | Current plan, next plan, open target editor, target chart, current review, month picker, historical review, today’s calendar and another day | 72 / 72 |
| Built-in participant demo | Plan, saved target, monthly review, expanded rates, filtered transactions, calendar, month picker and absent reporting cycle | 64 / 64 |

Each state ran at 360, 768, 1024 and 1440 px in both existing appearances with reduced motion enabled. The checks covered page overflow, 44 px controls, form field names, sampled text contrast of at least 4.5 to 1 and browser runtime errors. Keyboard testing uncovered an accordion that closed the target editor when Enter was pressed on “View chart”. The editor now uses the existing native disclosure, and the keyboard test passed.

Browser verification used disposable local records and the built-in demo. Financial read failures and a recorded zero were exercised in component tests. Physical-device and screen-reader testing remain open.

## Build and automated tests

The Next.js production build passed compilation, type checking and page generation. ESLint passed on the changed TypeScript and TSX files.

The full regression suite passed all **518 tests across 93 files**. The separate server TypeScript check and the whitespace check also passed. The four new regression tests cover historical targets, zero earnings, an absent wallet, failed reads, next-month planning without a current-wallet read, and the calendar’s thirty-day navigation limits.

## Changed files

| Area | Files |
| --- | --- |
| Shared presentation | [Planning heading and target summary](../../server/views/app/nicejobs/planning-summary.tsx), [planning styles](../../client/src/app/app/nicejobs/participant-planning.module.css), [native disclosure](../../client/src/components/ui/native-disclosure.tsx) |
| Participant screens | [Plan and monthly review](../../server/views/app/nicejobs/overview-progress.tsx), [month picker styles](../../client/src/app/app/nicejobs/overview-progress.module.css), [dashboard and loading states](../../server/views/app/nicejobs/participant-dashboard.tsx), [activity calendar](../../server/views/app/nicejobs/participant-calendar.tsx), [calendar styles](../../client/src/app/app/nicejobs/participant-calendar.module.css) |
| Goals and target editing | [Daily guidance](../../server/views/app/nicejobs/candidate-space.tsx), [personal goal section](../../server/views/app/nicejobs/candidate-vision.tsx), [personal goal form](../../client/src/app/app/nicejobs/vision-form.tsx), [monthly target form](../../client/src/app/app/nicejobs/monthly-target-form.tsx), [target controls](../../client/src/app/app/nicejobs/monthly-target.module.css), [refresh after saving a target](../../server/controllers/forms/monthly-target.ts) |
| Demo | [Dashboard](../../server/views/app/nicejobs/demo-dashboard.tsx), [plan and review](../../server/views/app/nicejobs/demo-finance.tsx), [activity source links](../../server/views/app/nicejobs/demo-participant-activity.tsx) |
| Verification | [Planning regression tests](../../server/tests/participant-planning-screens.test.ts), [coverage checklist](theme-coverage.md), [this report](participant-planning-qa.md), and the three screenshots linked above |
