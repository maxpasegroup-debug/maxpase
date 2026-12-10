# Batch 6 · Performance reviews

10 December 2026 · Worker and manager workspaces

| Screen | Change |
| --- | --- |
| Performance report | The period and overall result come first. Each measure compares the actual value, configured target and variance with units. Trends, evidence coverage, attention flags and released feedback are grouped with their actions. |
| Performance evidence | Each authorized source has a named record, labelled facts and a separate area for narrative fields. Workflow states and SOP versions retain their meaning. Returning opens the originating measure and preserves the report’s feedback page and directory filters. |
| Improvement plan | The review date, worker guidance and next permitted action lead the page. Objectives appear in due-date order, followed by support and review history. Managers confirm completion or cancellation. |

The three screens reuse the existing NiceJobs enrollment, workforce and finance design patterns. Status badges include text. Evidence timestamps use UTC because the evidence response supplies no viewer timezone. Report and plan dates use the timezone returned by their services. A daily report’s calendar date is displayed without timezone conversion. Plan support references show the authorized source name or record ID. The existing evidence detail route opens records linked to a report.

## Test results

| Check | Result |
| --- | --- |
| Production build | Passed, including TypeScript and static page generation |
| Full regression suite | 440 tests passed across 84 files, including 15 new performance-screen tests |
| PostgreSQL integration | Passed, including the worker and manager review lifecycle |
| Headless Chrome | 48 responsive and theme combinations passed, plus navigation and form interactions |
| Targeted ESLint and patch whitespace | Passed |

## Verification scope

- **Navigation.** Opened a worker report from a filtered directory page, followed its source evidence, returned to the same measure, then returned to the original list page. Tested independent review-history pagination and recovery from an unavailable evidence record.
- **Roles and records.** Tested the worker and manager routes and the presentation of tasks, leads, follow-ups, daily reports, training, SOP receipts and blockers. Covered private feedback, acknowledgement, draft and completed plans, unavailable sources and measures without sufficient history. Unavailable measurements and recorded zero values have distinct labels.
- **Browser interactions.** Used keyboard activation to open disclosures. Checked required fields, pending buttons, retained comments and evidence after a simulated save failure, cancellation dismissal and the confirmed command. The browser rendered the application’s real components with fixture data.
- **Responsive and accessibility checks.** Tested all six worker and manager screen variants at 360, 768, 1024 and 1440 px, in light and dark themes, with reduced motion enabled. Checked document overflow, sampled contrast of at least 4.5:1 and sampled control heights of at least 44 px.
- **Persistence.** The database test generates a real report from completed work in a disposable PostgreSQL database. It exercises evidence access, feedback acknowledgement, draft visibility, plan release, worker response, manager review, stale revisions, completion and source permission revocation.

## Changed files

| Area | Files |
| --- | --- |
| Screens and routing | [Report and evidence](../../server/views/app/nicejobs/performance-records.tsx), [improvement plan](../../server/views/app/nicejobs/improvement-plan.tsx), [performance workspace](../../server/views/app/nicejobs/performance-workspace.tsx), [participant dashboard](../../server/views/app/nicejobs/participant-dashboard.tsx) |
| Forms and styles | [Performance editor](../../client/src/app/app/nicejobs/performance-form.tsx), [performance screen styles](../../client/src/app/app/nicejobs/performance-records.module.css) |
| Tests | [Screen regressions](../../server/tests/nicejobs-performance-screens.test.ts), [database workflow checks](../../server/scripts/test-performance-records.ts), [PostgreSQL runner](../../server/scripts/test-postgres.ts) |
| Verification | [Coverage checklist](theme-coverage.md), [redesign audit](redesign-audit.md), [this report](batch-6-report.md) |

Batch 7 awaits approval. It covers participant resources, resource or procedure detail, participant messages and staff notifications.
