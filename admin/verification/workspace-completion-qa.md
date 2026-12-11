# NiceJobs workspace redesign and test report

11 December 2026 · Isolated local PostgreSQL and Chrome

## What changed

| Batch | Result |
| --- | --- |
| Discovery, sharing and notifications | Search is available from the account menu. Results open the matching role, training or resource. Assignment-scoped materials retain their filters. Inbox read actions, source links and retry pagination retain the participant’s context. The demo implements the same actions using its own records. |
| Earnings and finance | The summary shows posted figures and goal information. Incentives and statements use the wallet’s existing record layout, status labels, filters and phone cards. |
| Performance and work instructions | Reports and improvement plans share the existing performance detail layout. Workers can search published instructions, see the selected work record’s procedures and recover from an unavailable selection. |
| Account and participant activity | Account, support, practice and admissions use consistent headers. Practice keeps its selected topic when retried. Job Space offers a path to applications when opened without a reference. |
| Staff console | Actions meet the shared target size in the tested route states. The wallet-ledger shortcut opens Wallets. Workflow errors offer a return to their own workspace. Staff, audit, workforce and opportunity-version tables adapt to phone width. |
| Public and staff account pages | The openings catalogue exposes the existing exact job-code and engagement filters and carries them into pagination. Staff activation shares the admin account shell, retains entries after an error and checks matching PINs inline. Legal links, intake surfaces and account controls use existing theme values. |
| Loading and recovery | Participant routes use labelled skeletons with reduced-motion support. The public openings skeleton uses the same layout as the loaded page. |

The visual references were the existing Opportunities catalogue, My Wallet, performance record detail, admin reports and admin sign-in. The public landing page was excluded. The changes use the existing permission checks, services and database schema.

## Test results

| Check | Result |
| --- | --- |
| Production builds | The discovery, finance, performance and instructions, participant activity, staff, and public batches each completed a production build. The final production build passed TypeScript and generated all three static pages. |
| Static checks | Project-wide TypeScript and ESLint checks passed. Git reported no whitespace errors. |
| Regression suite | 521 tests passed in 94 files. Three new tests cover a failed search source, notification cursor retention and resetting an assignment-scoped library search. A focused rerun of lead and discovery tests passed all 12 tests after the last build fix. |
| Discovery workflows | 120 browser checks passed across signed-in and demo states. Cases included search results and empty results, opening a matching role, copying a demo resource, toggling notification read status, and following the source link. |
| Workspace routes | 488 layout checks passed across 16 participant and 45 staff destinations. Each visible page had a heading, each measured enabled action met the 44px target, each visible field had a label, and each document fit its viewport. Some detail routes show a record-selection, empty or access state. |
| Public routes | 88 browser checks passed across the catalogue, filtered empty state, legal pages, recovery, admin sign-in, activation, public intake, verification entry and 404. Public search and reset worked. All links on both legal pages were keyboard reachable. |
| Participant and staff actions | 32 layout checks passed across staff invitation states, practice review and populated Job Space. The browser tested PIN mismatch and failure recovery, practice scripts and responses, support-to-earnings navigation, instruction search, linked application navigation, audit filtering, and opening and leaving the message composer. |
| Local admissions intake | 16 layout checks covered an invalid referral and the confirmation receipt. Required contact fields and consent were enforced, and a fictional application submitted successfully. |
| Navigation overlays | The participant navigation drawer and account menu, staff drawer, workspace search and help popover opened by keyboard, closed with Escape and restored trigger focus. The staff appearance button switched themes and restored the saved choice. |
| Loading and error boundaries | 72 isolated browser checks passed across nine real route components, including announced loading states, reduced motion and gateway/workspace keyboard retry. The production server’s global 500 was not deliberately triggered. |
| Email and documents | All five verification email variants rendered at four widths, including the registration and staff-invitation actions. An issued offer and an accepted agreement each printed to four A4 pages. Text extraction found all eight synthetic policy sections in both PDFs. The five actual HTML messages were also opened in offline Thunderbird. Visual inspection confirmed the verification code, expiry notice and the relevant activation or verification action. [Native mail previews](verification-mail-client.png) |

Browser widths were 360, 768, 1024 and 1440px. The discovery, public and recovery suites measured sampled text contrast and checked both appearances. The broader route sweep checked layout, target sizes and field labels. This is an automated accessibility assessment. Manual screen-reader use and physical touch devices remain separate checks.

[Mobile search screenshot](workspace-search-mobile.png) · [Desktop resource library screenshot](resource-library-desktop.png)

## Route matrix

Each row covers four widths in light and dark appearance. Staff navigation tabs may scroll within their own container. The small-screen table retest used staff access, audit history, workforce and programme management. Row data comes from disposable accounts. No business records were published or payouts initiated.

| Role | Destination | Heading observed | Layout checks |
| --- | --- | --- | --- |
| Participant | `admission-tracker` | Admission Tracker | 8/8 |
| Participant | `earnings-overview` | My Earnings | 8/8 |
| Participant | `job-space` | My assignment | 8/8 |
| Participant | `notifications` | Notifications | 8/8 |
| Participant | `practice-room` | Conversation practice | 8/8 |
| Participant | `search` | Search | 8/8 |
| Participant | `share-resources` | Share & Resources | 8/8 |
| Participant | `work-sops` | Related work instructions | 8/8 |
| Participant | `worker-help` | Support & Help | 8/8 |
| Participant | `worker-incentives` | Incentives | 8/8 |
| Participant | `worker-performance` | My Performance | 8/8 |
| Participant | `worker-pips` | Improvement Plans | 8/8 |
| Participant | `worker-profile` | Account overview | 8/8 |
| Participant | `worker-sops` | Work instructions | 8/8 |
| Participant | `worker-statements` | Statements | 8/8 |
| Participant | `worker-training` | My Training | 8/8 |
| Staff | `office-admin` | Operations overview | 8/8 |
| Staff | `admin-search` | Search records | 8/8 |
| Staff | `staff-access` | Staff appointments and access | 8/8 |
| Staff | `founder-companies` | Organization directory | 8/8 |
| Staff | `founder-programmes` | Products & Programmes | 8/8 |
| Staff | `admin-communications` | Participant communications | 8/8 |
| Staff | `content-management` | Content library | 8/8 |
| Staff | `job-setup` | Launch job setup | 8/8 |
| Staff | `programme-management` | Journey and mission management | 8/8 |
| Staff | `templates` | Job postings | 8/8 |
| Staff | `drafts` | Job postings | 8/8 |
| Staff | `published` | Job postings | 8/8 |
| Staff | `finance-policies` | Policies | 8/8 |
| Staff | `finance-incentives` | Incentives | 8/8 |
| Staff | `finance-wallets` | Wallets | 8/8 |
| Staff | `finance-settlements` | Settlements | 8/8 |
| Staff | `finance-statements` | Statements | 8/8 |
| Staff | `finance-adjustments` | Adjustments | 8/8 |
| Staff | `registration-review` | Onboarding Management | 8/8 |
| Staff | `registered-participants` | Registered participants | 8/8 |
| Staff | `participant-support-queue` | Participant support | 8/8 |
| Staff | `active-workforce` | People and goals | 8/8 |
| Staff | `training-management` | Training | 8/8 |
| Staff | `activation` | Ready for Activation | 8/8 |
| Staff | `lead-pool` | Lead Pool | 8/8 |
| Staff | `pips` | Improvement Plans | 8/8 |
| Staff | `applications` | Applications | 8/8 |
| Staff | `admissions` | Admission verification | 8/8 |
| Staff | `finance-exceptions` | Exceptions | 8/8 |
| Staff | `admin-reports` | Analytics and reports | 8/8 |
| Staff | `admin-audit` | NiceJobs audit history | 8/8 |
| Staff | `workforce-command` | Workforce Command Center | 8/8 |
| Staff | `performance` | Workforce Performance | 8/8 |
| Staff | `workforce-exceptions` | Exceptions | 8/8 |
| Staff | `boss-system` | System and launch readiness | 8/8 |
| Staff | `intro-video` | Introduction Media Management | 8/8 |
| Staff | `automation-workflows` | Automation workflows | 8/8 |
| Staff | `automation-runs` | Execution monitoring | 8/8 |
| Staff | `worker-detail` | People and goals | 8/8 |
| Staff | `lead-policies` | Lead Policies | 8/8 |
| Staff | `performance-frameworks` | Performance Frameworks | 8/8 |
| Staff | `knowledge-detail` | Content library | 8/8 |
| Staff | `finance-ledger` | Wallets | 8/8 |
| Staff | `automation-detail` | Workforce control unavailable | 8/8 |
| Staff | `workforce` | Workforce | 8/8 |

## Remaining verification

The matrix documents the state each account could open. Staff financial approvals, scheduled or expired communications and record-specific actions need their own authorized records before every state can be marked Done. The staff email-only invitation was activated in the local setup. Its browser tests exercised validation and recovery. The director SMS challenge still needs a test delivery channel. Direct manual screen-reader and physical-device checks remain open in the [coverage checklist](theme-coverage.md).

## Changed files

This list covers the seven batches above, including files that already contained earlier work when these batches started.

### Discovery, sharing and notifications

- [server/views/app/nicejobs/discovery-layout.tsx](../../server/views/app/nicejobs/discovery-layout.tsx)
- [server/views/app/nicejobs/participant-search.tsx](../../server/views/app/nicejobs/participant-search.tsx)
- [server/views/app/nicejobs/share-resources.tsx](../../server/views/app/nicejobs/share-resources.tsx)
- [server/views/app/nicejobs/notification-center.tsx](../../server/views/app/nicejobs/notification-center.tsx)
- [server/views/app/nicejobs/participant-dashboard.tsx](../../server/views/app/nicejobs/participant-dashboard.tsx)
- [server/views/app/nicejobs/demo-opportunity-hub.tsx](../../server/views/app/nicejobs/demo-opportunity-hub.tsx)
- [server/views/app/nicejobs/demo-dashboard.tsx](../../server/views/app/nicejobs/demo-dashboard.tsx)
- [server/views/app/nicejobs/demo-participant-activity.tsx](../../server/views/app/nicejobs/demo-participant-activity.tsx)
- [client/src/app/app/nicejobs/dashboard-header-tools.tsx](../../client/src/app/app/nicejobs/dashboard-header-tools.tsx)
- [client/src/app/app/nicejobs/workspace-discovery.module.css](../../client/src/app/app/nicejobs/workspace-discovery.module.css)
- [client/src/app/globals.css](../../client/src/app/globals.css)
- [server/tests/participant-discovery.test.ts](../../server/tests/participant-discovery.test.ts)

### Earnings, performance and instructions

- [server/views/app/nicejobs/overview-progress.tsx](../../server/views/app/nicejobs/overview-progress.tsx)
- [client/src/app/app/nicejobs/overview-progress.module.css](../../client/src/app/app/nicejobs/overview-progress.module.css)
- [server/views/app/nicejobs/demo-finance.tsx](../../server/views/app/nicejobs/demo-finance.tsx)
- [server/views/app/nicejobs/finance-workspace.tsx](../../server/views/app/nicejobs/finance-workspace.tsx)
- [server/views/app/nicejobs/performance-records.tsx](../../server/views/app/nicejobs/performance-records.tsx)
- [server/views/app/nicejobs/performance-workspace.tsx](../../server/views/app/nicejobs/performance-workspace.tsx)
- [server/views/app/nicejobs/lead-workspace.tsx](../../server/views/app/nicejobs/lead-workspace.tsx) · Preserved the invalid-date form flow while fixing a TypeScript narrowing error found by the final build.
- [server/views/app/nicejobs/knowledge-workspace.tsx](../../server/views/app/nicejobs/knowledge-workspace.tsx)

### Account, activity and support

- [server/views/app/nicejobs/account-overview.tsx](../../server/views/app/nicejobs/account-overview.tsx)
- [server/views/app/nicejobs/overview-support.tsx](../../server/views/app/nicejobs/overview-support.tsx)
- [server/views/app/nicejobs/overview-opportunity.tsx](../../server/views/app/nicejobs/overview-opportunity.tsx)
- [server/views/app/nicejobs/job-space.tsx](../../server/views/app/nicejobs/job-space.tsx)
- [server/views/app/nicejobs/demo-admissions.tsx](../../server/views/app/nicejobs/demo-admissions.tsx)
- [client/src/app/app/nicejobs/overview-account.module.css](../../client/src/app/app/nicejobs/overview-account.module.css)
- [client/src/app/app/nicejobs/overview-opportunity.module.css](../../client/src/app/app/nicejobs/overview-opportunity.module.css)

### Staff workspaces and responsive tables

- [server/views/app/nicejobs/boss-workspace.tsx](../../server/views/app/nicejobs/boss-workspace.tsx)
- [server/views/app/nicejobs/workforce-control-workspace.tsx](../../server/views/app/nicejobs/workforce-control-workspace.tsx)
- [client/src/app/app/nicejobs/director-shell.module.css](../../client/src/app/app/nicejobs/director-shell.module.css)
- [client/src/app/app/nicejobs/admin-management.module.css](../../client/src/app/app/nicejobs/admin-management.module.css)
- [server/views/app/nicejobs/analytics-workspace.tsx](../../server/views/app/nicejobs/analytics-workspace.tsx)
- [server/views/app/nicejobs/analytics.module.css](../../server/views/app/nicejobs/analytics.module.css)
- [server/views/app/nicejobs/report-table.tsx](../../server/views/app/nicejobs/report-table.tsx)
- [server/views/app/nicejobs/programme-management.tsx](../../server/views/app/nicejobs/programme-management.tsx)

### Public, activation and loading states

- [server/views/sites/[site]/opportunities/page.tsx](../../server/views/sites/%5Bsite%5D/opportunities/page.tsx)
- [client/src/app/sites/jobs-ui/public-opportunities.module.css](../../client/src/app/sites/jobs-ui/public-opportunities.module.css)
- [client/src/app/sites/[site]/aira/apply/pba.module.css](../../client/src/app/sites/%5Bsite%5D/aira/apply/pba.module.css)
- [client/src/app/sites/jobs-ui/legal.module.css](../../client/src/app/sites/jobs-ui/legal.module.css)
- [client/src/app/sites/jobs-ui/account.module.css](../../client/src/app/sites/jobs-ui/account.module.css)
- [server/views/sites/[site]/activate/page.tsx](../../server/views/sites/%5Bsite%5D/activate/page.tsx)
- [client/src/app/sites/[site]/activate/jobs-director-form.tsx](../../client/src/app/sites/%5Bsite%5D/activate/jobs-director-form.tsx)
- [client/src/app/sites/jobs-ui/pin-field.tsx](../../client/src/app/sites/jobs-ui/pin-field.tsx)
- [client/src/app/sites/[site]/opportunities/loading.tsx](../../client/src/app/sites/%5Bsite%5D/opportunities/loading.tsx)
- [client/src/components/ui/loading-skeleton.module.css](../../client/src/components/ui/loading-skeleton.module.css)
- [client/src/components/ui/workspace-loading.tsx](../../client/src/components/ui/workspace-loading.tsx)

### Coverage and visual evidence

- [admin/verification/theme-coverage.md](../../admin/verification/theme-coverage.md)
- [admin/verification/workspace-completion-qa.md](../../admin/verification/workspace-completion-qa.md)
- [admin/verification/verification-mail-client.png](../../admin/verification/verification-mail-client.png)
- [admin/verification/workspace-search-mobile.png](../../admin/verification/workspace-search-mobile.png)
- [admin/verification/resource-library-desktop.png](../../admin/verification/resource-library-desktop.png)
