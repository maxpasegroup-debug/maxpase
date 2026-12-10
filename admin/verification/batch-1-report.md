# Batch 1 · Applicant screens

10 December 2026 · Verified on the local NiceJobs build

| Screen | What changed | Verification |
| --- | --- | --- |
| Available jobs | Reused Explore Opportunities cards. Each opening groups the job, terms, business division and start action. | Browser search stayed on Available jobs and displayed a clearable empty result. A rendering test checked that the selected job version reaches the start form. |
| My Applications | Cards lead with the job title, status and next step. Applicants can search by application ID, filter by status and open a record. | Opened a draft and a recorded application and returned to the list from each. Regression tests checked the return URL with a filter and pagination cursor. |
| Draft application | Questions and profile requirements come first. Review groups the answers, and validation identifies the field that needs attention. | Exercised Review and Back on a saved draft. Isolated interaction checks covered required-field focus, moving between questions, retained answers after a failed save and a success notification after a simulated submission. |
| Submitted application | The current status and next step lead into the timeline. Terms, profile, interviews and review information are grouped below or alongside it. | Opened a real orientation-invited record and verified its timeline. A submitted-record test checked the next step, timeline and withdrawal ordering. The isolated withdrawal dialog named the action and Cancel dismissed it. |

## Build and tests

| Check | Result |
| --- | --- |
| Production build, `npm --prefix server run build` | Passed compilation, TypeScript checking and page generation. |
| Full suite, `npm --prefix server test` | 392 tests passed in 79 files. |
| New applicant screen tests | All six passed. They cover the start route, record links and filters, saved draft answers, submitted hierarchy, empty states and access denial. |
| ESLint | Passed on all eight changed TypeScript and TSX files. |

## Browser and accessibility checks

| Screen | 360 px | 768 px | 1024 px | 1440 px |
| --- | --- | --- | --- | --- |
| Available jobs | Pass | Pass | Pass | Pass |
| My Applications | Pass | Pass | Pass | Pass |
| Draft application | Pass | Pass | Pass | Pass |
| Recorded application | Pass | Pass | Pass | Pass |

Each check loaded the signed-in screen and measured its document width. All 16 fit without horizontal scrolling. The draft form moved focus to the invalid question and the review heading. The record links use normal browser navigation after a repeated client-side transition triggered the gateway recovery screen during testing.

The marked Reset your PIN error now uses the same semantic colors as other shared alerts and toasts. The actual recovery screen was inspected in dark appearance. The same component was rendered in both appearances and its computed text and background colors measured.

| Appearance | Text | Surface | Contrast |
| --- | --- | --- | --- |
| Light | `#942641` | `#fff0f3` | 7.28:1 |
| Dark | `#ffb3c3` | `#402631` | 8.11:1 |

Both pairs exceed the WCAG AA threshold for normal text. These measurements cover the recovery alert. Live PIN recovery email delivery, live application submission and live withdrawal were outside the interaction checks. The submission fixture used a simulated response and the withdrawal check ended at Cancel.

## Changed files

| Area | Files |
| --- | --- |
| Applicant views | [Applicant lists and record detail](../../server/views/app/nicejobs/applicant-applications.tsx), [application workspace](../../server/views/app/nicejobs/application-workspace.tsx), [participant route dispatch](../../server/views/app/nicejobs/participant-dashboard.tsx), [interviews and offers](../../server/views/app/nicejobs/recruitment-workspace.tsx) |
| Applicant controls and layout | [Application form](../../client/src/app/app/nicejobs/application-form.tsx), [candidate journey](../../client/src/app/app/nicejobs/candidate-journey.tsx), [applicant layout styles](../../client/src/app/app/nicejobs/applicant-applications.module.css) |
| Shared theme and feedback | [Theme tokens](../../client/src/app/nicejobs-theme.css), [feedback control](../../client/src/components/ui/feedback.tsx), [feedback styles](../../client/src/components/ui/feedback.module.css) |
| Regression tests | [Applicant screen tests](../../server/tests/nicejobs-applicant-screens.test.ts) |
| Verification | [Theme coverage](theme-coverage.md), [redesign audit](redesign-audit.md), [this report](batch-1-report.md) |

## Remaining work

Batch 2 covers the participant enrollment list and detail, the staff orientation and OJT queue, and assigned training reviews. Batches 2–8 await approval. [Remaining screens by batch](redesign-audit.md#redesign-candidates-and-approval-batches)
