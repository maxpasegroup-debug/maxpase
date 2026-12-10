# Batch 7 · Resources, messages and staff notifications

10 December 2026 · Participant and staff workspaces

| Screen | What changed |
| --- | --- |
| Work resources | Workers can scan the title, type, version, priority, summary and last update. Applying a filter starts on the first page. Opening a record and returning restores the original page and filters, including inside a job’s Resources tab. |
| Resource or procedure detail | The content and ordered steps lead into the worker’s response and version dates. Instructions keep their checklists, warnings, escalation guidance, task references and related resources. Existing controls handle authorized downloads and approved customer material. |
| My messages | Read status and acknowledgement appear separately. Workers can mark a message read, acknowledge its version or confirm an archive. When acknowledgement is required, the archive action becomes available after the receipt is recorded. |
| Staff notifications | The inbox shows each update’s title, message, read state and time. Read filters, pagination and the read/unread action retain the selected company and business area. Staff dates use UTC. Participant dates use the timezone returned with the record. |

## Build

The production build, TypeScript check and static page generation passed.

## Tests

| Check | Result |
| --- | --- |
| Regression suite | 453 tests passed across 85 files, including 13 Batch 7 screen tests. |
| PostgreSQL integration | The full workflow suite and the dedicated authenticated staff notification suite passed in disposable databases. A worker opened a resource from a procedure, marked a message read, acknowledged it and archived it. The required acknowledgement blocked early archive. Staff tests verified scope, unread indicators, pagination and read/unread persistence. |
| Responsive layout and accessibility | Headless Chrome exercised the four screens, including resource, procedure and opened-message detail variants, at 360, 768, 1024 and 1440 px in light and dark modes. The 48 combinations checked document overflow, sampled text contrast of at least 4.5:1 and interactive control heights of at least 44 px with reduced motion enabled. |
| Browser interactions | Keyboard navigation opened a result and returned to its filtered page. Submitting a changed search reset its cursor. Escape closed the message confirmation dialog and returned focus to its button. The form showed pending state and recovered from a simulated save error on retry. The loading skeleton and unavailable-record alert were also exercised. The staff filter supported arrow keys, and both read toggles carried the correct division. |
| Static checks | Targeted ESLint and patch whitespace checks passed. |

Browser checks used the real components with fixture records and simulated form responses. The database tests independently exercised persisted records, permissions and the staff HTTP action.

## Changed files

| Area | Files |
| --- | --- |
| Screens and styling | [Participant resource list, inbox and detail](../../server/views/app/nicejobs/participant-knowledge.tsx), [staff notifications](../../server/views/app/nicejobs/admin-notifications.tsx), [screen styles](../../client/src/app/app/nicejobs/knowledge-records.module.css) |
| Entry points and return navigation | [Knowledge workspace](../../server/views/app/nicejobs/knowledge-workspace.tsx), [participant dashboard and search](../../server/views/app/nicejobs/participant-dashboard.tsx), [workspace breadcrumb labels](../../client/src/app/app/nicejobs/dashboard-shell.tsx), [job resources tab](../../server/views/app/nicejobs/job-space.tsx), [Share & Resources links](../../server/views/app/nicejobs/share-resources.tsx) |
| Tests | [Screen regressions](../../server/tests/nicejobs-knowledge-screens.test.ts), [worker receipt integration](../../server/scripts/test-knowledge-receipts.ts), [PostgreSQL runner](../../server/scripts/test-postgres.ts) |
| Verification | [Coverage checklist](theme-coverage.md), [redesign audit](redesign-audit.md), [this report](batch-7-report.md) |

Batch 8 covers programs, projects, tasks and goals. It awaits approval.
