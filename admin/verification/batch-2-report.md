# Batch 2 · Enrollment and training reviews

10 December 2026

| Screen | Change |
| --- | --- |
| My enrollments | Each card leads with the role, division, status and progress through orientation and on-the-job training. Opening a record and returning preserves the search, filters and page. |
| Enrollment detail | The eligible phase action, current practical requirement or readiness request appears first. The learner can find instructions, evidence, feedback, daily reports, milestones and the training team in the same record. |
| Orientation and OJT | Staff can see review workload for the current page, filter by the existing criteria and sort the results. On phones, each table row becomes a labelled card. |
| Assigned training reviews | Submitted evidence appears beside its permitted decision. A failed save retains the decision, private reason and participant feedback. An eligible readiness decision appears ahead of the activity history. |

The screens reuse the NiceJobs application cards, progress bars, disclosures, admin records table and semantic colors. Workload counts cover the current results page. Review controls follow the permissions returned for each enrollment.

## Verification

| Check | Result |
| --- | --- |
| Production build | Passed compilation, TypeScript checking and static page generation. |
| Full Vitest suite | 400 tests passed across 80 files. |
| New screen regressions | Eight passed. Cases cover participant return links, progress and next activity, manager filters, assigned-only queues, submitted evidence and decisions, readiness priority, orientation start and denied access. |
| PostgreSQL integration | Passed using the project’s disposable database runner. It exercised scoped enrollment lists, assigned-review visibility, onboarding and training-related submissions and feedback. |
| ESLint | All seven changed TypeScript and TSX files passed. |

Commands from the project root were `npm --prefix server run build`, `npm --prefix server test`, `npm --prefix server test -- --run server/tests/nicejobs-enrollment-screens.test.ts` and `npm --prefix server run test:postgres`.

## Browser results

| Populated screen | 360 px | 768 px | 1024 px | 1440 px |
| --- | --- | --- | --- | --- |
| Participant enrollment list | Pass | Pass | Pass | Pass |
| Participant enrollment detail | Pass | Pass | Pass | Pass |
| Staff orientation and OJT queue | Pass | Pass | Pass | Pass |
| Assigned reviews list | Pass | Pass | Pass | Pass |
| Assigned review detail | Pass | Pass | Pass | Pass |

Each populated screen fit the measured document width in the isolated browser fixture. At 360 px, staff table rows rendered as cards and the filter toggle opened with Enter.

- **Signed-in local application.** Staff sign-in succeeded. The manager queue displayed its empty state, preserved a submitted search and offered Clear filters. Its navigation opened the assigned-review queue. The participant account displayed the existing accepted-offer access message.
- **Participant interaction.** Submitting an empty evidence field focused it. A valid simulated submission disabled the button while pending and displayed a success notification. Returning to the enrollment list worked.
- **Reviewer interaction.** The submitted evidence opened beside the decision. Rework required written feedback. A simulated failed save preserved the decision, private reason, feedback and confirmation. Retrying displayed a success notification.
- **Cancellation.** The confirmation named the enrollment action. Both Cancel and Escape dismissed it and restored keyboard focus to the triggering button.
- **Contrast.** Measured OJT badge text against its surface at 12.05:1 in light appearance and 10.17:1 in dark appearance. Secondary heading text against the page background measured 5.84:1 and 10.03:1, respectively.

The local accounts had no enrollment available for a live review. Populated screens and UI submissions used isolated fixture data and simulated action responses. Database-backed integration tests ran separately. No live training decision, evidence submission or cancellation was recorded.

## Changed files

| Area | Files |
| --- | --- |
| Participant and staff screens | [Enrollment lists](../../server/views/app/nicejobs/enrollment-list.tsx), [enrollment detail and workflow controls](../../server/views/app/nicejobs/enrollment-detail.tsx), [onboarding workspace](../../server/views/app/nicejobs/onboarding-workspace.tsx), [participant dispatcher and loading state](../../server/views/app/nicejobs/participant-dashboard.tsx) |
| Layout and forms | [Enrollment styles](../../client/src/app/app/nicejobs/enrollments.module.css), [training action forms](../../client/src/app/app/nicejobs/onboarding-form.tsx), [confirmation dialog focus](../../client/src/components/ui/confirmation-form.tsx) |
| Tests | [Enrollment screen regressions](../../server/tests/nicejobs-enrollment-screens.test.ts) |
| Verification | [Coverage checklist](theme-coverage.md), [redesign audit](redesign-audit.md), [this report](batch-2-report.md) |

## Next batch

Batch 3 awaits approval. It covers My Day, My Work, daily reports and the monthly activity plan. [Remaining batches](redesign-audit.md#redesign-candidates-and-approval-batches)
