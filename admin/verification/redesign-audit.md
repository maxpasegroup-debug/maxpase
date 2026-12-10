# NiceJobs redesign audit

10 December 2026 · Redesign checkpoint after Batch 8

The first redesign should follow an applicant from choosing an opening to checking a submitted application. The existing Explore Opportunities screen establishes the visual language. The application workspace then switches to a generic record heading, a second navigation row and long stacks of terms, evidence and actions. The job title and the applicant’s next step should lead this flow.

## What was inspected

The source scan covered 23 App Router page entries including the public home, the participant and staff dispatchers, their record-detail branches, six error boundaries, the custom 404 and four route loading boundaries. The route index lists 52 participant view keys including four shared portal lists, and 56 staff destinations including aliases. These are entry points, not counts of distinct layouts. The pre-redesign JSX index identified six modal declarations, three drawers, eight menu or popover declarations, six confirmation-form call sites, 22 tables and 114 other form declarations. Shared renderers appear once. The landing page and its navigation were inspected for scope only. [Full route and component index](theme-coverage.md)

Staff visibility follows company, business area, grants and record ownership. The staff roles below describe the work a permitted user can perform. The same screen can expose different actions to a reader, an assigned reviewer and a manager. Applicants, selected candidates, active workers, public visitors and development-only demo users were traced separately. [Participant dispatcher](../../server/views/app/nicejobs/participant-dashboard.tsx) · [Staff grants](../../client/src/lib/nicejobs-control-navigation.ts) · [Staff dispatcher](../../server/views/app/nicejobs/boss-workspace.tsx)

The applicant detail was inspected in a signed-in browser. Its timeline and Withdraw application control were present. Phase 3 also exercised the account and common screens at four widths. Findings about other conditional records below come from renderer and stylesheet inspection. Live keyboard, contrast and state coverage by role remain acceptance checks for each approved batch. [Browser and regression results](phase-3-report.md)

## Role coverage

| Viewer | Entry points and conditional screens inspected |
| --- | --- |
| Visitor and returning account holder | Home, contact redirect, public opportunities, legal pages, login drawer, email verification, activation, PIN setup, legacy recovery, PIN recovery and the local referral form with its receipt. |
| Registering participant | Signup, introduction, About You, PIN setup, next step, next stage, target completion, plan completion and registration completion. Registration state decides the permitted step. |
| Applicant | Today, opportunities and their details, draft and submitted applications, interviews and offers when available, journey, missions, profile, security, notifications and support. |
| Selected candidate | Accepted agreement, assigned orientation, practical jobs, training evidence, enrollment readiness, progress and the activation-pending workspace. |
| Active worker | Assigned work, leads, follow-ups, daily reports, resources, messages, wallets, incentives, statements, payouts, performance evidence and improvement plans. |
| Scoped recruitment, admissions and training staff | Application queue and record, interview scheduling and assigned evaluation, offer review, admission evidence, enrollment review, training content and activation. |
| Scoped workforce managers and support staff | Workforce records, individual assignments, monthly plans, lead policies and ownership, performance reports, improvement plans, exception queues and support cases. |
| Scoped finance staff | Decision queues, rules, wallets, ledger, adjustments, settlement reviews, statements, payout intents and reconciliation exceptions. Read and decision grants are checked separately. |
| Directors, executives and staff with administrative grants | Overview, organization, job and programme setup, staff access, communications, registry editors, reports and print/export, audit, reviewed workflows, execution history and system readiness. |
| Local demonstration participant | Development-only Today, journey, practical jobs, practice, opportunity details, agreements, finance, admission tracker, notifications, profile and the explicit outside-demo state. |

## Existing pages to use as design references

| Reference | Reuse |
| --- | --- |
| [Explore Opportunities](../../server/views/app/nicejobs/explore-opportunities.tsx) | Job title as the scan anchor, contextual status, labelled filters, one prominent action on each card and the matching loading layout. |
| [Participant communications](../../server/views/app/nicejobs/communication-inbox.tsx) | Staff title bar, primary action, status tabs, search, filters and a meaningful empty state within one panel. |
| [Admission verification](../../server/views/app/nicejobs/admissions-review.tsx) | Keep the queue and its selected evidence legible as distinct tasks. Use the same scope, list return path and review controls. |
| [Analytics and reports](../../server/views/app/nicejobs/analytics-workspace.tsx) | KPI summary above detail, period controls, export and readable mobile report rows. |
| [Account overview](../../server/views/app/nicejobs/account-overview.tsx) | Group related settings, use descriptive action labels and preserve the existing participant navigation. |

Reuse the existing NiceJobs surface, text, accent, border, focus, status and motion tokens under the relevant route shell. Retain the existing appearance modes and shared Form, TextField, ChoiceField, Feedback, loading skeleton, confirmation and records-table components. [Theme](../../client/src/app/nicejobs-theme.css) · [Shared controls](../../client/src/components/ui)

## Redesign candidates and approval batches

The table records the original findings for each affected screen, the user’s purpose and data, and the primary action already supported. Some screens share a route and differ by record or state. Each numbered batch contains three or four screens. Priorities reflect user impact. The first four screens all have existing data and actions.

| Batch | Screen and role | Purpose and data | Existing main action | What needs redesign |
| --- | --- | --- | --- | --- |
| **1** | Available jobs / start application · applicant · gateway `view=apply` | Pick an opening using published jobs, descriptions and disclosed terms | Start an application for the selected version | The fallback listing diverges from Explore Opportunities. Give the role title, terms and start action the same order on each card. |
| **1** | Draft application · applicant · `my-applications&reference=…`, draft | Complete required answers and any configured orientation or consent steps | Save or submit when eligible | Record metadata and navigation precede the task. Group questions, give errors a field location and preserve saved answers. |
| **1** | My Applications list · applicant · `my-applications` | Find a saved or submitted application by job, reference and status | Open the application | The reference is the linked heading and the job title is secondary. Lead with job and status, retain the searchable reference and cursor. |
| **1** | Submitted application detail · applicant · same reference route after submission | Track eligibility, screening, interviews, offer and recorded decisions | Take the available next step, or read the timeline while waiting | Terms, candidate history and withdrawal compete for attention. Put status and next step together and keep withdrawal separately accessible. |
| **2** | Enrollment list · selected candidate · `my-onboarding&section=records` | Find assigned enrollments by job version and stage | Open an enrollment | Uses the generic workspace header and nested navigation after the training hub. Carry through the hub’s card titles and progress treatment. |
| **2** | Enrollment detail · selected candidate · `my-onboarding&reference=…` | Follow orientation, OJT requirements, milestones and reviewer feedback | Continue the next eligible activity | Requirements and readiness share a long column. Mark completed work and put the next eligible real assignment first. |
| **2** | Orientation and OJT queue · training manager · admin `onboarding` | Find an enrollment using candidate, reviewer, status and readiness | Open the record for review | Participant and manager layouts share a generic list. Give the staff queue a compact result summary and preserve filters on return. |
| **2** | Assigned training reviews · assigned reviewer · admin `my-reviews` | Review assigned submissions and supporting evidence | Record the permitted review | The reusable enrollment layout has several competing sections. Put the pending evidence and reviewer action together. |
| **3** | My Day · active worker · `my-day` | Plan today from scheduled tasks, blockers, leads and completed work | Open the priority task or follow-up | Several text summaries precede task cards. Lead with today’s actionable work and keep due dates and timezone visible. |
| **3** | My Work · active worker · `my-work` | Do assigned jobs using instructions, status, blockers and evidence | Open or update an assigned task | Task and lead summaries share the page. Group actual assignments by status and place the eligible action on each card. |
| **3** | Daily reports · active worker · `worker-reports` | Report work using completions, blockers and recent reports | Submit the daily report when available | Yesterday’s reports compete with the current entry. Separate the current form from read-only history. |
| **3** | Monthly activity plan · workforce manager · admin `monthly-activity-plans` | Select an assignment and month, preview planned work, see generation and closure history | Preview, generate or close the selected plan as permitted | Search, period chooser, schedule, totals and history lack a single reading order. Reuse the report header and phone rows. |
| **4** | Wallet · active worker · `worker-wallet` | Understand balance, progress and transactions | Inspect the ledger or linked statement | Training and lead progress appear above the wallet. Put money, period and status first. |
| **4** | Incentive detail · worker or finance reviewer · `worker-incentive-detail`, `finance-incentive-detail` | Explain a recorded amount from its rule, decision and evidence | Inspect supporting records or take an authorized decision | Amount, status and evidence need a stable reading order across the two roles. |
| **4** | Statement detail · worker or finance staff · `worker-statement`, `finance-statement` | Reconcile an immutable statement, period and line items | Read or download the issued statement | Snapshot amount, dates and status read as separate text lines. Reuse the summary and preserve all entries. |
| **4** | Payout list · worker or finance staff · `worker-payouts`, `finance-payouts` | Track recorded payout intents and payment evidence | Inspect payout status or record a verified transfer when authorized | Use clear status wording and dates. Visually distinguish an internal intent from a verified payment. |
| **5** | Assigned leads · worker · `my-leads` | Locate owned leads by source, status, priority and search | Open a lead | Inline controls and flat records make the next follow-up hard to scan. Use the existing queue pattern. |
| **5** | Follow-up queue · worker · `my-followups` | Prioritize overdue and upcoming contacts | Open the due follow-up | Summary counts and queues repeat similar information. Put overdue work first with its recorded date. |
| **5** | Lead detail · owner or scoped manager · `lead-detail` | Review ownership, activity, next contact and assignment history | Log activity or take the permitted assignment action | Multiple histories and forms have equal weight. Lead with ownership and next contact, then show timestamped history. |
| **6** | Performance report · worker or reviewer · `worker-performance-detail`, `performance-detail` | Compare recorded expectations, actual results and manager feedback | Inspect recorded supporting evidence | Metrics, narrative and evidence use the same stacked layout. Group by measure and period. |
| **6** | Performance evidence · worker or reviewer · `worker-performance-evidence`, `performance-evidence` | Inspect the record behind a report | Read the source and return to the report | The evidence key/value display needs readable dates, units and a clear return path. |
| **6** | Improvement plan · worker or manager · `worker-pip`, `pip-detail` | Follow plan milestones, due dates and reviews | Open or update the next permitted review | Separate milestone status and next review from past updates. |
| **7** | Participant resource list · active worker · `worker-resources` | Find published material available to this worker | Open the authorized resource | Global list styles differ from the participant resource hub. Carry over title, type and summary. |
| **7** | Resource or procedure detail · worker · `knowledge-detail` | Read a version, related procedures and acknowledgement requirements | Read or acknowledge where required | The body, version information and acknowledgement history need separate sections. |
| **7** | Participant messages · worker · `worker-messages` | Read published messages and required acknowledgements | Open the message or acknowledge | Uses the general knowledge listing. Reuse inbox hierarchy and distinguish acknowledged from merely opened. |
| **7** | Staff notifications · authorized staff · admin `admin-notifications` | Find time-stamped notifications by read state | Mark an item read or unread | Notification rows use finance-record styling. Reuse the existing notification and communications list patterns. |
| **8** | Programs · participant with program read · gateway `programs` | Browse program names and statuses | Read the list or fetch its next page | Generic Records layout and “NO DATA” fallback need a program-specific heading and empty state. |
| **8** | Projects · participant with project read · `projects` | Browse permitted project titles, statuses and available dates | Read or paginate | Uses the same generic record heading and bare list. |
| **8** | Tasks · participant with task read · `tasks` | Browse scoped task titles, statuses and due dates | Read or paginate | A flat date and status row obscures overdue work. Only label it overdue when supported by the actual date and state. |
| **8** | Goals · participant with goal read · `goals` | Browse scoped goals, statuses and target dates | Read or paginate | Uses the same “NO DATA” response across scopes. Distinguish an empty list from filtered results where the service allows it. |

[Application renderer](../../server/views/app/nicejobs/application-workspace.tsx) · [Enrollment renderer](../../server/views/app/nicejobs/onboarding-workspace.tsx) · [Work assignments](../../server/views/app/nicejobs/employee-workspace.tsx) · [Finance](../../server/views/app/nicejobs/finance-workspace.tsx) · [Lead queues](../../server/views/app/nicejobs/lead-workspace.tsx) · [Performance](../../server/views/app/nicejobs/performance-workspace.tsx) · [Resources](../../server/views/app/nicejobs/knowledge-workspace.tsx) · [Workspace record lists](../../server/views/app/nicejobs/gateway-records.tsx)

## Modal, drawer and error-page findings

| Surface | Role, purpose and data | Main action | Disposition |
| --- | --- | --- | --- |
| Shared action confirmation | Participant or staff. The calling form supplies an action prompt and optional action label. | Confirm the named operation or cancel. | Candidate for the owning batch. The generic header “Confirm action” leaves the specific consequence in the body. Prefer the existing action wording, preserve initial focus on Cancel. |
| Sign out / exit demo dialog | Participant or demo user. Shows the active session action. | Sign out, leave demo or cancel. | Existing modal pattern. Verify Escape and focus return with the account menu. |
| Admin workspace search | Authorized staff. Searches only accessible destinations. | Open a matching workspace. | Reference for keyboard search and returning focus. |
| Delete directory entry | Directory administrator. Shows the selected entry, confirmation and stale/error states. | Confirm deletion or reload a stale record. | Retain named operation. Test selection and cancellation with a disposable fixture. |
| Add business area | Job editor. Shows new area inputs and current form state. | Create the area or cancel. | Existing modal. Verify narrow layout and inline errors with job editor work. |
| Appearance chooser | Visitor or signed-in user. Shows existing appearance choices. | Apply appearance. | Retain existing choices. Check reduced motion and contrast separately. |
| Participant navigation drawer | Participant. Shows the stage-appropriate navigation. | Open a destination. | Existing navigation reference. Test focused link and close on phone. |
| Admin navigation drawer | Authorized staff. Shows scoped navigation groups. | Open a permitted workspace. | Existing reference. Test nested groups and restored focus. |
| Sign-in drawer | Visitor or returning participant. Contains mobile and PIN fields, recovery and validation. | Sign in. | Existing account treatment. PIN toggle and viewport fit previously exercised. |
| Menus and popovers | Participant alerts, participant account, month picker, staff More actions, staff help, staff account, compact staff rail and landing menu. | Open notification, follow the selected action, pick a month or navigate. | Indexed individually. Recheck keyboard, dismissal, touch targets and focus in their owning screens. The landing menu is excluded from redesign. |
| Scoped access denied | Worker or staff requesting an unavailable workspace. Shows a scope-safe explanation. | Return to the allowed workspace or learning. | Staff has a branded notice. Some participant or service error branches show a header and a plain paragraph. Reuse the existing recovery presentation, preserving access checks. |
| Missing page (404) | Any visitor following a missing page. Shows explanation and recovery link. | Go to NiceJobs home. | Branded page and HTTP 404 verified. |
| Failure boundaries | Root and global, app workspace, admin, gateway and signup. Show a scoped recovery message. | Refresh or retry. | Existing PageRecovery treatment. Exercise real boundary behavior with an isolated failure fixture. |
| Empty, gated and unavailable records | Participants and staff. Includes unconfigured offers, locked chapters, empty queues and temporarily unavailable reads. | Follow the real next step or retry where supported. | Keep meaningful locked states. Replace raw messages such as “OFFER NOT CONFIGURED” with role-specific wording in the owning batch. |

Menus provided inside shared select components are covered by their field owner. Compose, edit, receipt, preview and detail panels rendered inline are part of their host page. The custom input overlays include the country chooser and shared ChoiceField. The source index points to each detected JSX form and table. [Overlay and form index](theme-coverage.md#forms-tables-and-overlays-by-implementation)

## Other routes reviewed

The public home and contact redirect, account and registration steps, legal pages, local PBA referral application and receipt, profile sections, participant journey, missions, training overview, earning plan, earnings overview, admission tracker, support, notifications and 30-day calendar already have a dedicated presentation or lead to an existing screen. Staff overview, search, organization, job postings, admissions, onboarding management, content, communications and analytics also have reusable layouts. The index includes additional finance, audit, activation, exception and automation variants. Their empty, data-rich and permission-specific states remain QA items. Demo-only examples and production views are listed separately in the existing regression report. [Coverage by route](theme-coverage.md) · [Historical workflow tests](component-test-report.md)

## Backend support and acceptance

- The public openings query supports kind, exact code, cursor and page size. Cross-page title or location search needs a backend contract. The signed-in application list already has a search contract. [Public opportunity query](../../server/services/nicejobs/applications.ts)
- The four generic portal lists expose a cursor and a small row projection. Cross-page search, totals, full history and row-detail actions require additional support. The portal service can return an empty collection when a read grant is absent. A UI-only change cannot reliably distinguish that from an empty dataset. [Portal list service](../../server/services/portals/service.ts)
- Payout intent, settlement approval and verified transfer are distinct records and capabilities. Use only the transitions and timestamps returned for that viewer. [Finance renderer](../../server/views/app/nicejobs/finance-workspace.tsx)
- At each batch checkpoint, test populated, loading, empty, error and success states where applicable, the real primary action, preservation of fields and filters, and keyboard focus. Check 360, 768, 1024 and 1440px, touch targets, AA contrast, 150–250ms motion and reduced motion. Record the build, changed files, unresolved states and remaining batches before requesting approval again.

All eight redesign batches are complete. The wider responsive, accessibility and consistency review remains open for surfaces marked Partial in the [coverage checklist](theme-coverage.md). [Batch 8 results and changed files](batch-8-report.md) · [Batch 7 results and changed files](batch-7-report.md) · [Batch 6 results and changed files](batch-6-report.md) · [Batch 5 results and changed files](batch-5-report.md) · [Batch 4 results and changed files](batch-4-report.md) · [Batch 3 results and changed files](batch-3-report.md) · [Batch 1 results and changed files](batch-1-report.md) · [Batch 2 results and changed files](batch-2-report.md)
