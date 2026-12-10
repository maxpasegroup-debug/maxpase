# Batch 4 · Wallet, incentives, statements and payouts

10 December 2026

| Screen | Result |
| --- | --- |
| Worker wallet | Each currency wallet leads with available posted funds and a link to transactions. The breakdown shows posted, pending, approved, reserved and verified amounts separately. Work progress and the day-30 review follow the wallet. Transaction filters support description, posting month and entry type. A worker can open a transaction, inspect its incentive or statement source and return to the filtered records. |
| Incentive detail | Workers and reviewers see the recorded amount, status, eligibility and earning period first. Calculation inputs, configured rule and supporting evidence have separate sections. Tier increments and cumulative schedules are readable, including fixed and percentage increments. The existing grants and record status determine whether monthly reconciliation or repricing is available. |
| Statement detail | The issued total, settlement approval and payout status appear together. The page shows a verified transfer amount when the service supplies one. Search and 20-line pages help users find an entry. The CSV contains the full original statement, including ledger IDs, currency and amounts in minor units. |
| Payout list | Workers and finance staff see the request amount, evidence status and available payment verification date on each record. Staff can open the verification form for a pending record when they have reconciliation permission. The form checks the reference, currency code and amount format and preserves input after a failed submission. Live queue and dated snapshot filters survive pagination. |

Money uses the project’s existing currency formatter. Each wallet retains its own currency and precision. Periods use UTC and show fractional seconds when the recorded timestamp includes them. The payout list service supplies the verification date for a receipt but omits the request creation timestamp, so pending requests show their evidence status without a creation date.

## Build and test results

| Check | Result |
| --- | --- |
| Production build | Passed optimized compilation, TypeScript checks and static page generation. |
| Full Vitest suite | 416 tests passed across 82 files, including eight new finance screen tests. |
| PostgreSQL integration suite | Passed in the project’s disposable test database. It covered permissions, wallet liabilities, credits, adjustments, settlement approval, transfer evidence and receipt replay. |
| ESLint | All five changed TypeScript and TSX files passed. |

Commands from the repository root were `npm --prefix server run build`, `npm --prefix server test`, `npm --prefix server test -- server/tests/nicejobs-finance-screens.test.ts` and `npm --prefix server run test:postgres`.

## Browser checks

The populated browser fixtures use the application’s actual screen, form, navigation and CSV components. Chrome exercised nine views at 360, 768, 1024 and 1440 px in both existing appearances with reduced motion enabled.

| Populated view | 360 px | 768 px | 1024 px | 1440 px |
| --- | --- | --- | --- | --- |
| Wallet directory, ledger and transaction detail | Pass | Pass | Pass | Pass |
| Worker and staff incentive details | Pass | Pass | Pass | Pass |
| Worker and staff statement details | Pass | Pass | Pass | Pass |
| Worker and staff payout lists | Pass | Pass | Pass | Pass |

All 72 combinations fit the document width. Ledger and statement tables became labelled cards at 360 px. Sampled headings, status badges, navigation and submit controls met 4.5:1 contrast, and sampled interactive controls were at least 44 px high.

- **Wallet navigation.** Opening a wallet cleared the directory search from the ledger. Opening a transaction, following its incentive source and returning restored the transaction, ledger and original directory search in sequence.
- **Statement export.** After paging and filtering to one matching entry, the browser downloaded the actual CSV. It contained the header and all 24 fixture lines, including the first and last ledger references.
- **Transfer verification.** Enter opened the staff disclosure. Required inputs and an invalid currency blocked submission. A valid attempt disabled the button while pending. The evidence survived a simulated save failure and a confirmed retry submitted the expected statement ID, currency and minor-unit amount. The worker view offered read-only navigation.
- **Signed-in local admin.** The actual local payout page showed its empty state and fit the full console at all four widths. A participant-name search preserved the input and displayed the filtered empty state. Clear filters returned to the directory.

The local admin scope contained no payouts. Populated interactions used fixtures and simulated mutations. Persistence and authorization were verified in PostgreSQL. No live payment or receipt was created.

## Changed files

| Area | Files |
| --- | --- |
| Views and routing | [Finance record screens](../../server/views/app/nicejobs/finance-record-screens.tsx), [finance workspace](../../server/views/app/nicejobs/finance-workspace.tsx), [participant dashboard](../../server/views/app/nicejobs/participant-dashboard.tsx) |
| Forms and presentation | [Command form validation](../../client/src/app/app/nicejobs/lead-form.tsx), [finance record styles](../../client/src/app/app/nicejobs/finance-records.module.css) |
| Tests | [Finance screen regressions](../../server/tests/nicejobs-finance-screens.test.ts) |
| Verification | [Coverage checklist](theme-coverage.md), [redesign audit](redesign-audit.md), [this report](batch-4-report.md) |

Batch 5 awaits approval. It covers assigned leads, the follow-up queue and lead detail.
