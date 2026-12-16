# NICEJOBS Admin Control Center

## Admin workspace

NICEJOBS already has a staff workspace. The Jobs gateway authenticates the existing portal session, checks PIN activation and requires a Director appointment or Boss authority before rendering management views. The control panel resolves the company and division through the access engine. Its nine navigation groups contain individual permission keys. Record reads and commands have additional checks in their domain services.

The Next.js client and the Express server share the same views and actions. PostgreSQL holds the operational records. Prisma provides the application queries and the relational schema. The participant demonstration in this directory uses a separate local SQLite store. Its missions, levels and balances are examples for development. Operational screens must read the corresponding domain records.

### Management coverage

| Module | What staff can do in the panel | Scope or dependency |
| --- | --- | --- |
| 01 Executive dashboard | Filter by division, opportunity and dates. Inspect registrations, admissions, conversions, workforce, mission activity, eligibility and outstanding liabilities. Open the matching queue or export the figures. | Historical mission participation counts people with recorded activity. Exact historical roster membership would require a separate snapshot source. |
| 02 Participants | Search and page through registrations including people awaiting their first assignment. Inspect verification, consent, onboarding and workforce records. | Contact details, roles and operational records each require their source permissions. |
| 03 Onboarding | Review orientation, OJT, evidence, readiness and activation. Open a registered participant’s enrollment and see outstanding work. | HR and human review control activation. |
| 04 Opportunities | Manage AIRA and Nidus templates, job versions, prerequisites, agreements, applications and offers. Submit, review and publish a revision. | Publishing requires an independent approval for the current revision. |
| 05 Journey and levels | Edit the welcome chapter, preview upcoming chapters and manage the published requirements for the two launch opportunities. | Levels 4 and 5 are editorial previews. |
| 06 Missions and tasks | Author versioned orientation and training activities, assign tasks, review evidence and track completion. | Mission and eligibility reports use operational records. |
| 07 Learning and training | Edit curricula, review training by version, and report training completion and approved readiness. | Personnel can only open the training records their role covers. |
| 08 AI mentor | Author, preview and independently publish or pause three-round practice scenarios. Review aggregate recorded participant mentor usage. | Scenario publication and provider-backed mentor responses have separate permissions. |
| 09 Activities and monthly plans | Create daily or weekly templates, preview dated assignments, generate participant tasks, close a month and roll into the next cycle. | Published plans preserve the template values used to generate them. Repeated generation reuses recorded slots. |
| 10 Enquiry and CRM | Manage the Lead Pool, assignment, counselling and follow-ups. Link an enquiry to an admission and report conversion. | Historical conversions require a recorded link to the enquiry. |
| 11 Admissions | Filter and paginate admission history, search references and open the referral, enquiry, verification and payment evidence. | Queues respect company, product, division and opportunity. |
| 12 Verification | Review payment, referral and partner evidence, reconcile source events, inspect reversals and decide admission eligibility. | The verifier must be a different person from the recorder and beneficiary. |
| 13 Incentive policy | Author and version incentive rules, review submitted earnings and apply the relevant policy to calculations. | Approval and posting remain separate actions. |
| 14 Earnings and ledger | Inspect wallets, statements, corrections and currency-specific current and historical balances. Export statements and report figures. | The monthly posting total uses the ledger credit’s posting date. |
| 15 Payouts | Review settlements, payout requests, verified transfer receipts and reconciliation failures. | Live bank or payment-provider execution requires a configured integration. |
| 16 Analytics and reports | Select a report and group rows by report, opportunity or unit. Compare equal periods, download CSV, or print to PDF. | Each row inherits its source permissions. Live balances and queues carry an as-of date. |
| 17 Content and resources | Manage SOPs and resources by version and audience, submit for review, publish, schedule, expire or archive. | Jobs reads the shared knowledge service. |
| 18 Notifications | Read the staff inbox, mark messages read and manage participant communications, audiences and publication. | External delivery depends on approved channel configuration and delivery evidence. |
| 19 Support and disputes | Assign and escalate cases, resolve them with a participant-visible response and inspect case history. | Staff-only notes and routing details are protected. |
| 20 Staff and permissions | Inspect HR appointments, membership status and roles. Authorized administrators can change Jobs roles, suspend or reactivate an appointment’s membership and revoke sessions. | Three unassigned role templates cover reporting, training review and participant support. Delegated administrators manage independent appointments within their own authority. Invitations use the canonical Boss and HR activation process. |
| 21 Settings and audit | Open authorized settings and readiness controls, search audit history and export the selected audit page. | Infrastructure, external provider credentials and sensitive deployment settings are configured outside this panel. |

### Entry points

- Open `/admin` to reach the Jobs portal. An activated Jobs staff session opens its first authorized workspace.
- **Daily work** opens the overview, onboarding reviews, admission verification and reports. The overview shows available counts, pending reviews, upcoming tasks and recent activity. Expand **Detailed analytics** for reporting dates, trends and opportunity comparisons.
- The sidebar groups the other available pages under **Operations**, **Setup & content** and **Office tools**. Select the star beside a page name to pin it for this account and scope in the current browser. Use **Ctrl K** or **⌘ K** to find a page or search operational records.
- Navigation comes from `client/src/lib/nicejobs-control-navigation.ts`. Each service checks its own read and mutation permissions. A selected division further restricts the result.
- PostgreSQL migrations install constraints and indexes for monthly activity templates, cycle snapshots and generated task slots. Run the existing database setup against the intended deployment before enabling the planner there.

### Assign practical training

1. In **Journey and mission management**, open an editable opportunity version. Expand **Practical training · small jobs** to set each job’s title, instructions, due interval and evidence requirement. Save the version and use the existing approval and publication workflow. Participants starting this version receive its jobs when their assignment is created.
2. To give an existing participant a job, select **Level participants**, open their workforce record, and choose **Assign a small job**. The practical-training checkbox controls whether that job contributes to the level.
3. The participant completes the job in **My Journey** or **My Training**. Finishing a job records work progress. Admission verification and ledger posting follow their own workflows.

### Module navigation checks

The 21 modules in the delivery table were reviewed through 23 staff destinations at 390 px and 1366 px, including the workforce directory and notification inbox. Each rendered its workspace heading inside the page width. The page finder accepts terms such as “level builder” and “assign small job” within the current staff member’s authorized navigation.

### Executive dashboard metric definitions

The Jobs admin page reads these figures through `executiveOverview` in `server/services/nicejobs/command-center.ts`. Its reporting queries are in `executive-outcomes.ts`, `finance-attention.ts` and `incentive-liabilities.ts`. Each card requires `nicejobs.command.read` and the source permission within the same division. An authorized empty result displays zero. A card outside the viewer's scope is hidden.

| Card | Unit and source | Reporting period | Attribution and source permission |
| --- | --- | --- | --- |
| Total registered participants | One existing, non-deleted account per distinct user ID with a successful `nicejobs.applicant.registered` audit event | First signup through the dashboard read time, using `AuditEvent.createdAt` | Career Hub, with `audit.read`. Includes deactivated accounts and self-registrations before email verification or any assignment. |
| New registrations in range | First successful registration per distinct user ID, including accounts deleted later | Defaults to month to date. Custom dates include both the start and end days in UTC, up to the dashboard read time. | Same Career Hub grant. A later assignment or repeated event leaves the original registration date intact. |
| Active Academic Advisors and Active Defence Career Mentors | One person per role with a current, readiness-approved assignment and active membership covering its division | Snapshot at the dashboard update time | AIRA Startup Skool and Nidus Academy respectively, with `nicejobs.workspace.read`. |
| Active participants | One person with at least one assignment meeting the active role criteria | Snapshot at the dashboard update time, independent of trend dates | All templates in the authorized divisions, or the selected opportunity, with `nicejobs.workspace.read`. |
| Onboarding completions | One enrollment with a recorded completion time and a successful, audited ready decision | All completions through the dashboard update, independent of trend dates and later assignment status | Application division and opportunity in the NiceJobs product, with `nicejobs.onboarding.read`. |
| Enquiries generated | One CRM lead with a participant assignment on its original `CREATE` activity | All participant intakes through the dashboard update, independent of trend dates | Lead division and participant’s opportunity at intake, with `nicejobs.lead.pool.read`. The card opens the matching Lead Pool records. |
| Cumulative incentive liabilities | Outstanding posted incentive balance for each currency. Signed posted credits, adjustments and reversals less independently verified payments. | Live balance across all dates | Wallet assignment division and opportunity, with wallet, person, workforce and dashboard read access. Opens the contributing wallets. |
| Approved payouts | One recorded payout request against an approved settlement statement with its posted settlement debit | All requests through the dashboard update, grouped by currency | Wallet assignment division and opportunity. Requires payout, person and workforce read access alongside dashboard access. Transfer confirmation is recorded separately. |
| Failed or pending financial operations | One submitted incentive earning, wallet adjustment, settlement period or approved payout request still awaiting action, plus one wallet per current reconciliation failure | Live queue counts, independent of the trend dates | Each queue requires its own finance permission alongside dashboard, person and workforce access in the same division. Settlements use the policy’s opportunity. Other records use the wallet or earning assignment’s opportunity. |
| Admissions pending verification | One `NiceJobsAdmission` currently in `PENDING_VERIFICATION` | Current backlog across all `recordedAt` dates | Referral assignment's division within the Nice Jobs product and company, with `nicejobs.finance.reconcile`. |
| Verified eligible admissions | One independently verified admission meeting its opportunity's configured net payment threshold, using the existing `qualifyingAdmissions` rule | Current eligibility across all verification dates. Verified refunds or cancellations can reduce this figure. | Same admission scope and permission. Each admission belongs to the opportunity version on its referral. |

Registration precedes opportunity selection. Both signup counts belong to Career Hub even if the participant later works in another division. Historical imports without signup evidence fall outside the registration cohort. The **Weekly registrations** chart shows six consecutive seven-day periods ending on the dashboard read date (UTC). It uses the same first successful registration per account and the same Career Hub audit grant. The date filter applies to the detailed trend below.

**Assignment activity** shows active assignments as a percentage of all assignments in the selected workforce scope. The footer lists the total, active assignments and assignments in other states. With no assignments, the gauge displays an empty state.

Under **Opportunity metrics**, staff can select **All opportunities**, **AIRA Startup Skool** (`JOB-001`) or **Nidus Academy** (`JOB-DCM`). All opportunities includes every template in the authorized scope. A partner selection counts assignment records across all versions of its template, including earlier versions. Admissions must have both a referral and an assignment for that partner. The assignment card opens the workforce directory filtered to the same template when the viewer can access matching records.

The role cards count distinct people across all visible versions and divisions of each opportunity. Someone active in both roles counts once in each. Both the assignment status and lifecycle must be active, onboarding must be ready, and its linked readiness review must have a ready outcome. Activation and the start date must fall at or before the dashboard update. An assignment stops counting at its end date. The opportunity filter selects the matching role card. The comparison shows both roles in the **People active in role** row.

With **All opportunities** selected, **Active participants** counts that same person once across every qualifying assignment, including assignments on other templates. Selecting a partner shows its distinct participant count.

**Opportunity performance comparison** always shows both partners for the selected division. Each column links to that partner’s dashboard cards. Assignments use the workforce read scope. Pending and verified eligible admissions use the finance reconciliation scope. The counts cover all dates and use the same definitions as the corresponding cards. A historical record with different referral and assignment partner codes contributes only to the all-opportunities total.

The date range under **Dashboard trends** applies to registration, verified admissions, mission activity, historical liabilities and the enquiry funnel’s intake cohort. The date controls are available when an authorized trend source is present. The existing date parameters support saved dashboard links. Switching opportunities preserves the period, and resetting the period preserves the opportunity. Both trends include zero-count periods and group longer ranges into weekly, calendar-month or year intervals.

**Verified admissions trend** counts currently eligible admissions by `NiceJobsAdmission.verifiedAt` in the inclusive UTC date range. It uses the same division, opportunity and finance reconciliation grant as the verified eligible admissions card. One pass through the shared eligibility rule produces both the all-date card and the chart. Each eligible admission verified within the window through the dashboard read time contributes to one bucket. Later verified refunds or cancellations can reduce an earlier period’s count. The card links to the chart and continues to show the total across all dates.

The standard permission seed defines `audit.read` so administrators can assign it without provisioning a Boss account. The seed creates the permission definition. Staff grants remain explicit.

### Access and verification

| Actor or permission | Expected behavior |
| --- | --- |
| Signed-out visitor | Admin sign-in at `/admin`, participant sign-in at `/login`. |
| Signed-in participant | Participant gateway for their own work. Opening the admin console requires a separate administrator session. |
| Active Director or authorized Boss | Only workspaces granted within the company and selected division. Revoked appointments must fail the existing portal or authority check. |
| `nicejobs.command.read` | Executive overview. Metrics, audit activity and financial totals require their own read scopes. |
| Workspace read grant | May open the corresponding list. Each detail read and mutation still uses the owning service's authorization. |
| Financial approver | The finance service enforces scope, request state and applicable independent approval. Published rules and provider evidence govern downstream results. |

## Reporting definitions

The selected UTC period is inclusive. CSV and print views use the same report rows as the screen. The CSV includes company, division scope, opportunity, period, read time, unit and currency. Selecting a group changes the presentation and export order. Zero means the viewer can read the source and it returned no matching records.

Previous-period comparisons use the same number of calendar days immediately before the selected range. Enrollment conversion follows the selected enrollment cohort through the read time. Level progression counts recorded application, onboarding and readiness milestones by opportunity. Retention counts people from the previous calendar month’s daily-report cohort who filed again by the selected end day. Mission participation counts distinct people within each chart bucket and cannot be summed across buckets.

Reassigning an enquiry, scheduling a follow-up or recording a partner confirmation preserves the original enquiry count. A staff-created lead enters the ordinary Lead Pool. The enquiry card and its filtered queue share the same participant intake query, opportunity and snapshot time.

Expand **Failed or pending financial operations** to open the queues included in the total. Earnings and adjustments count while under review or approved for posting. Settlement periods count while in review or granted approval for posting. Positive payout requests backed by a posted settlement debit count until an independently verified receipt arrives. A wallet counts once if its latest reconciliation failed and has a matching recorded exception. A later successful check clears it. Draft calculations, open settlement periods and historical provider notices sit outside these queues.

**Cumulative incentive liabilities** starts counting an earning when its wallet credit posts. Settlement approval moves money into the payout reserve and leaves the outstanding amount intact. Independent transfer verification reduces it. Each currency keeps its own total, including zero when its posted balance has been fully settled or reversed. The wallet list shows the amounts that make up those totals.

The **enquiry-to-admission funnel** counts participant-created enquiries from the selected UTC dates. Its next stages count the enquiries with a recorded admission and those with an independently verified admission through the dashboard update. Each enquiry counts once per stage, even if multiple admissions name it. The verified admission rate uses all enquiries in the cohort as its denominator. Dashboard, Lead Pool and finance reconciliation access must overlap in the same division.

Staff can copy the NiceJobs enquiry ID from Lead Pool details to the optional field in Admission verification when recording an admission. The original participant assignment and referral must match. Admissions with no explicit enquiry link remain in their ordinary queue. Those records contribute no conversions to the funnel.

For payouts, the paid-incentives report counts the amount on payout requests with independently verified receipts in the selected period. An approved request can still await transfer confirmation. Monetary rows identify their currency or minor-unit denomination.
