# Batch 3 · Worker activity and monthly planning

10 December 2026

| Screen | What changed |
| --- | --- |
| My Day | The day’s task counts lead into the highest-priority task returned for this work window. Its instructions, deadline, SOP and available actions sit together. The report and blocker links retain the assignment. Learning, earnings and goals remain available below the daily work. |
| My Work | Tasks are grouped by status within the current results page. The practical-training badge identifies jobs flagged as level training. Search, filters and cursor links retain the selected assignment. |
| Daily reports | Today’s submission or correction comes before recent revisions. A correction starts with the latest notes and requests a reason. Completed work, open blockers and manager feedback have separate sections. Failed submissions retain the worker’s input. |
| Monthly activity plan | Managers can search active assignments, choose a month, preview up to six templates and see which tasks have been generated. The schedule supports status filtering, 20-row pages and sorting within each page. Filtering and pagination preserve the preview. Eligible month-end reviews include a confirmation dialog, and closed plans expose the existing rollover action when permitted. |

## Verification

| Check | Result |
| --- | --- |
| Production build | Passed Next.js compilation, TypeScript checks and static page generation. |
| Full Vitest suite | 408 tests passed across 81 files. |
| New screen regressions | Eight passed. They exercise the priority task, selected assignment, status grouping, access-limited and empty states, report corrections, directory scope, schedule pagination, template selection, closure and rollover. |
| PostgreSQL integration suite | Passed against a disposable database. Coverage includes practical-job assignment and evidence, participant isolation, monthly previews, stale templates, concurrent generation, month-end closure and rollover. |
| Lint | All nine changed TypeScript and TSX files passed ESLint. |

Build and test commands were `npm --prefix server run build`, `npm --prefix server test`, `npm --prefix server test -- server/tests/nicejobs-worker-screens.test.ts` and `npm --prefix server run test:postgres`.

## Browser checks

| Populated view | 360 px | 768 px | 1024 px | 1440 px |
| --- | --- | --- | --- | --- |
| My Day | Pass | Pass | Pass | Pass |
| My Work | Pass | Pass | Pass | Pass |
| Daily reports | Pass | Pass | Pass | Pass |
| Monthly assignment directory | Pass | Pass | Pass | Pass |
| Monthly plan and schedule | Pass | Pass | Pass | Pass |

Each cell covers light and dark appearance in Chrome with reduced motion enabled. The populated screens fit the document width. At 360 px the directory and schedule displayed labelled cards. Sampled titles, badges, current navigation and submit controls met 4.5:1 contrast. Sampled interactive controls measured at least 44 px high. These are targeted accessibility checks.

- **Signed-in local admin.** Normal sign-in opened the protected console. The monthly assignment directory had zero active records in this account’s scope. A submitted search retained its value and showed the filtered empty state. Clear search restored the directory.
- **Worker actions.** Enter expanded the task action panel. Start task sent the task revision and the in-progress transition. Submitting an incomplete report correction focused the missing reason. A valid attempt disabled the button while saving. After a simulated failure, both notes and reason remained, and retry submitted the revision being corrected.
- **Monthly planning.** Selecting six templates disabled the seventh choice. Removing one enabled it again. The preview and next-page links retained all selected templates. Escape dismissed the month-end confirmation without submitting and preserved the review text. Confirmation submitted the close command.
- **Loading.** The worker skeleton exposed its loading status. The monthly plan uses the existing admin loading and recovery boundaries.

Populated browser checks used the application’s real view and form components with fixture records and simulated mutation responses. Persistence and permissions were exercised separately in the PostgreSQL suite. No participant or plan was created in the signed-in local account.

## Changed files

| Area | Files |
| --- | --- |
| Worker screens and routing | [worker-activity.tsx](../../server/views/app/nicejobs/worker-activity.tsx), [employee-workspace.tsx](../../server/views/app/nicejobs/employee-workspace.tsx), [participant-dashboard.tsx](../../server/views/app/nicejobs/participant-dashboard.tsx), [participant-nav.tsx](../../client/src/app/app/nicejobs/participant-nav.tsx) |
| Monthly plan | [monthly-activity-plans-workspace.tsx](../../server/views/app/nicejobs/monthly-activity-plans-workspace.tsx), [monthly-template-picker.tsx](../../client/src/app/app/nicejobs/monthly-template-picker.tsx) |
| Forms and styles | [employee-form.tsx](../../client/src/app/app/nicejobs/employee-form.tsx), [monthly-activity-form.tsx](../../client/src/app/app/nicejobs/monthly-activity-form.tsx), [worker-activity.module.css](../../client/src/app/app/nicejobs/worker-activity.module.css) |
| Tests | [nicejobs-worker-screens.test.ts](../../server/tests/nicejobs-worker-screens.test.ts) |
| Verification | [Coverage checklist](theme-coverage.md), [redesign audit](redesign-audit.md), [this report](batch-3-report.md) |

Batch 4 awaits approval. It covers the wallet, incentive detail, statement detail and payout list.
