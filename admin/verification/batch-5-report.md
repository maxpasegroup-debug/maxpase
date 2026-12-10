# Batch 5 · Assigned leads, follow-up queue and lead detail

10 December 2026 · NiceJobs participant and admin workspaces

| Screen | What changed | Verification |
| --- | --- | --- |
| Assigned leads | Cards show the enquiry name, workflow state, priority, source, owner status and update time. Filters and the current page survive opening a lead and returning. The available queue offers the claim form. | Assigned, available, empty, filtered and paged results. Invalid date ranges retain the submitted filters. |
| Follow-up queue | The worker’s schedule starts with overdue and today’s counts. Contacts are grouped by due time in the worker’s timezone. Records already shown in the queue are omitted from the additional calendar list. | Local-day boundaries, overlapping calendar windows, search, schedule filters and return to the originating queue page. |
| Lead detail | Owner, next action, next follow-up and phone appear first. Contact logging, follow-ups, activity and ownership use the existing role-specific controls. Reassignment, unassignment and cancellation have explicit confirmation. | Participant, manager and read-only records, contact logging and validation, access recovery, history paging links and admission-tracker return. |

## Build and regression checks

| Check | Result |
| --- | --- |
| Production build | Passed, including TypeScript and page generation |
| Full Vitest suite | 425 tests passed across 83 files, including nine lead-screen regressions |
| Disposable PostgreSQL integration suite | Passed, including the contact and follow-up lifecycle |
| Targeted ESLint and patch whitespace checks | Passed |

The PostgreSQL run used the application’s lead service and a disposable database. It verified that retrying a contact creates one activity and one scheduled follow-up. It rejected a stale revision, persisted a completed follow-up and its successor, then cancelled the successor and cleared the next-contact record. It also verified the owner-only read restriction and read-only behavior after a test grant was removed.

## Browser checks

The browser rendered the application’s actual components, using fixture records for assigned leads, available leads, the follow-up queue, owner detail, manager detail and a closed lead. Each view was checked at **360, 768, 1024 and 1440 px**, in both light and dark themes.

- All 48 combinations fit the viewport. Sampled headings, badges, navigation and submit controls met 4.5:1 contrast. Sampled controls were at least 44 px high.
- Keyboard activation opened the disclosures. A lead opened from a filtered queue returned to the same search and page. Editing a search reset pagination, and clearing filters restored the lead list.
- Choosing a next follow-up time required a purpose. A simulated save failure retained the contact outcome. The retry included the expected lead revision, confirmation and UTC time.
- Dismissing cancellation retained the reason and sent no command. Confirming passed the lead and follow-up revisions. The manager reminder carried the lead revision. Clearing the optional enquiry location submitted an empty value. The closed record exposed its history without mutation forms.
- The local admin sign-in returned **“Too many requests. Try again later.”** The live signed-in console check is unverified. Populated browser scenarios used fixtures and simulated responses. The separate PostgreSQL tests exercised persistence and authorization.

The queue uses the existing cursor pages. When a selected follow-up is outside the current detail page, the screen identifies that condition and provides the existing follow-up pagination.

## Changed files

| Area | Files |
| --- | --- |
| Views and routing | [Lead queues](../../server/views/app/nicejobs/lead-records.tsx), [lead detail](../../server/views/app/nicejobs/lead-detail.tsx), [lead workspace](../../server/views/app/nicejobs/lead-workspace.tsx), [participant dashboard](../../server/views/app/nicejobs/participant-dashboard.tsx) |
| Controls and styles | [Lead form](../../client/src/app/app/nicejobs/lead-form.tsx), [confirmation form](../../client/src/components/ui/confirmation-form.tsx), [lead styles](../../client/src/app/app/nicejobs/lead-records.module.css) |
| Tests | [Lead screen regressions](../../server/tests/nicejobs-lead-screens.test.ts), [PostgreSQL integration assertions](../../server/scripts/test-postgres.ts) |
| Verification | [Coverage checklist](theme-coverage.md), [redesign audit](redesign-audit.md), [this report](batch-5-report.md) |

Batch 6 awaits approval. It covers the performance report, performance evidence and improvement plan.
