# Batch 8 · Participant workspace records

10 December 2026 · Programs, Projects, Tasks and Goals

Participants can open **Workspace records** from their account menu and switch between the four lists. Each list has named columns, a page count and a labelled card layout on narrow screens. Filters and pagination are bookmarkable. Clearing filters keeps the current page.

| Screen | What the participant can see |
| --- | --- |
| Programs | Name, status and program type |
| Projects | Project name, status and target date, including an explicit message when a date is missing |
| Tasks | Task name, status and due date with UTC time. A past deadline is flagged on a task in an open state. |
| Goals | Goal name, status and target date |

Search and status filters apply to the current page of up to 50 records. A participant can move to the next page with both filters active, even when the current page has no matches. The existing portal service supplies a cursor and returns only the fields available to the signed-in participant. Cross-page search, a total for the entire list and record details would need additional backend support.

## Build

The production build passed TypeScript checking, generated all three static pages and completed route optimization. ESLint passed on the edited TypeScript and TSX files.

## Test results

| Check | Result |
| --- | --- |
| Full Vitest suite | 469 tests passed across 86 files, including 16 focused gateway tests. |
| Route and state tests | Covered populated lists, name and status filters, cursor encoding, empty results, missing dates, completed and overdue tasks, registration and access redirects, loading skeletons and retry messages. Loading and error states were component-tested. |
| PostgreSQL regression suite | The repository’s full integration run passed, including authenticated workflows, division isolation, finance, performance and rollback checks. |
| Database and access | An isolated PostgreSQL database held 52 visible records per list. The participant received 50 on the first page and the remainder on the next. The four lists excluded another division’s records. Programs excluded archived entries. A participant without list read grants received empty results on all four screens. |
| Signed-in browser workflows | Passed account-menu entry and return, keyboard list switching and visible focus, combined search and status filters, preserved input, clear filters, filtered pagination, end-of-list recovery, sign-out and the signed-out redirect. |
| Responsive layout and accessibility | All 32 combinations passed in Chrome across four screens at 360, 768, 1024 and 1440px in light and dark mode, with reduced motion enabled. Checks covered horizontal overflow, visible card labels on narrow screens, sampled 44px controls and sampled text contrast of at least 4.5 to 1. |

## Changed files

| Area | Files |
| --- | --- |
| Participant routes and list contents | [Gateway route](../../server/views/sites/%5Bsite%5D/gateway/page.tsx), [record lists](../../server/views/app/nicejobs/gateway-records.tsx), [view names](../../client/src/lib/gateway-records.ts) |
| Controls and presentation | [Filter form](../../client/src/app/app/nicejobs/gateway-record-filters.tsx), [responsive list styles](../../client/src/app/app/nicejobs/gateway-records.module.css), [submit button](../../client/src/components/ui/submit-button.tsx) |
| Participant navigation | [Account menu](../../client/src/app/app/nicejobs/dashboard-header-tools.tsx), [translated menu label](../../client/src/lib/participant-language.ts) |
| Loading and recovery | [Gateway loading state](../../client/src/app/sites/%5Bsite%5D/gateway/loading.tsx), [gateway retry state](../../client/src/app/sites/%5Bsite%5D/gateway/error.tsx) |
| Tests | [Gateway screen and route tests](../../server/tests/nicejobs-gateway-records.test.ts) |
| Verification | [Coverage checklist](theme-coverage.md), [redesign audit](redesign-audit.md), [this report](batch-8-report.md) |

All eight numbered redesign batches are complete. The wider cross-site review remains open for the Partial surfaces in the coverage checklist.
