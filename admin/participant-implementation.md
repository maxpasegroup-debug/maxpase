# NICEJOBS participant implementation and verification

## Architecture audit

The participant portal is served by the existing Next gateway at `/sites/jobs/gateway`. It resolves the portal, session, PIN activation, and participant or staff scope before dispatch. The React workspace uses HeroUI v2, Tailwind and CSS modules. Server actions forward forms to authorized Express controllers. Prisma reads workforce records from PostgreSQL. The practice resource service stores uploaded media in a private Cloudflare R2 bucket. The development gateway uses separate revision-checked SQLite state on loopback.

| Feature | Existing implementation | Gap identified | Implementation path |
| --- | --- | --- | --- |
| Authentication and orientation | Introduction playback gate, OTP, PIN, consent, portal sessions and offer-linked planning | Personal planning was gated behind an offer | Save About You, ecosystem orientation, target and personal plan before an offer. Preserve the independent activation flow. |
| Today and navigation | Participant gateway and shared dashboard shell | Incomplete navigation, generic next step | Shared screen registry and scoped next action |
| Journey and missions | Interactive Japanese 3D map, published training, work and demo catalogs | Live detail routing and task gates | Extend the existing gateway and services |
| Mentor | Authorized TARA application and worker tools, transcripts, daily guidance | No primary Mentor destination | Surface existing tools and scoped practice |
| Admissions | Worker lead and referral services, CRM verification | Participant entry and follow-up paths | Extend scoped lead workflows |
| Earnings | Published policies, wallet ledger, statements, adjustments | Demo tier limits, recognition and reversals | Separate demo policy snapshots from live ledger |
| Profile and support | Applicant details, goal editing, notification inbox, PIN recovery | Persisted support requests and intro preference | Use portal identity, validated forms and audited writes |
| 30-day progress | Application, training and worker records, monthly reviews | No dated activity timeline | Project recorded activity into participant-local calendar dates |
| Staff | Existing Boss and director controls for training, media, CRM, finance | Journey publication and support handling | Extend authorized panel |

## Practical training in a level

In **My Journey**, open an assigned opportunity level to see its small jobs. Each job shows instructions, status, deadline and any evidence requirement. Start the job, do the work, then open it again to submit the result. **My Training** links back to the same assignment. **My Missions** includes the jobs under the Practical training category.

For example, an Academic Advisor might follow up on assigned enquiries, prepare two admission files for review, and submit a daily follow-up summary. The manager can choose different jobs for each published version or assign work to one participant.

The level counts completed practical jobs against all its assigned practical jobs. Cancelled and ordinary monthly tasks are excluded. A new assignment with zero jobs waits for its first job. Independently verified admissions still determine admission-based unlocks and earnings.

### Screen checks

The 13 participant destinations in the overview opened at 390 px and 1366 px in the local demo, with no page-wide horizontal scrolling. The phone check also followed an AIRA level job through starting, saving a draft, reloading, and submitting the activity. The PostgreSQL integration fixture exercises staff assignment, mandatory evidence, completion and exclusion of ordinary work from the level total.

## Implementation by phase

| Phase | Delivered in the existing system |
| --- | --- |
| 1 · Audit | Traced the two gateway modes, account and authorization boundaries, existing recruitment, training, work, finance, communications and operational services. |
| 2 · Shared UI | Thirteen screen destinations, primary desktop and mobile navigation, contextual detail links, current-page state, account menu and sign-out confirmation. |
| 3 · Journey | Five interactive flags and accessible list, chapter detail, lock information, mission filters, direct task links, checkpoints, notes and verification feedback. Live eligibility comes from approved records. |
| 4 · Learning and Mentor | Recording and caption playback, saved progress, assessments, text and voice rehearsal, scoped application and worker guidance, conversation threads, history and links to relevant work. |
| 5 · Opportunities and admissions | Published opportunity details, consent and assignment checks, named role selection, owner-scoped enrolment and CRM actions, consented enquiries, follow-ups, verification details and referral attribution. |
| 6 · Earnings | Effective policies, fixed monthly cycle and target history, estimates, cumulative entitlements, incremental credits, independent posting and repricing, adjustments, calculator and statement export. |
| 7 · Remaining screens | Approved shareable resources, local-day calendar with task and application drill-down, account preferences, authenticated PIN change, notification updates, persistent support and staff responses. |
| 8 · Demonstration | Twelve presets for Rahul, separate development SQLite sessions, local reviewer commands, fictional admissions, retry protection, cycle rollover and durable learning history. |
| 9 · Verification | Service and UI tests, generated schema, type checks, lint, production build, isolated database and Chromium smoke tests. Results follow below. |

## Screen and action inventory

All keys below use the existing `/sites/jobs/gateway?view=KEY` route. Details stay in the participant workspace. The private split by role also applies on direct loads. For example, an unpublished job has no public terms to display, a pending record has no earned credit, and an unauthorized participant has no approval action.

| Screen | View | Participant actions and source |
| --- | --- | --- |
| Today | `home` | Open the next eligible activity, resume in-progress work, inspect journey, earnings, assignments, CRM, Mentor and all tasks. Task guidance, current chapter, pipeline and wallet are read from participant services. |
| My Journey | `journey-map` | Choose any of five flags or the keyboard-accessible list. Open a completed or active chapter, read a locked chapter’s criteria and progress, inspect a future teaser, continue the next activity or ask Mentor. |
| My Missions | `missions` | Filter, clear filters, open a mission, start or resume eligible activities, read prerequisites, check pending/completed work, review feedback and retry when the activity permits. |
| Learn | `training-resources` | Open published resources, play/pause/resume available media, save a checkpoint, open the next eligible lesson, attempt an assessment and review its result, or start practice. |
| AI Mentor | `mentor` | Review the authorized next step, select a question, send, retry, start a new conversation, revisit recorded guidance, open related permitted training/work, rehearse, or contact support. Live tools require configuration and the required access. Demo replies use fictional scenario evidence. |
| My Earning Plan | `vision` | Edit or cancel a target, save a validated whole-rupee amount, inspect the applicable policy, calculate an estimate and view the monthly plan. |
| Opportunities | `opportunities` | Search available publications, view details, check eligibility and continue an existing application or assignment. |
| Opportunity Details | `opportunity-details` | Read published terms and requirements, open training, missions and resources, review an actual offer, explicitly accept its issued version, or return to the list. |
| My Admissions | `admission-tracker` | Select an authorized opportunity, add/edit consented enquiries, search/filter/reset, record contact, schedule follow-up, inspect the workflow/application, refresh and view the independent verification outcome. |
| Share & Resources | `share-resources` | Select a role, filter and search approved materials, preview/open, download permitted files, copy approved messages, copy an attributed referral URL, or invoke browser sharing where available. |
| My Earnings | `earnings-overview` | Select a month, distinguish earned, pending, payable and paid, inspect policy, transactions, linked admissions and adjustments. Open an authorized statement, export or contact support. |
| 30-Day Progress | `progress-30` | Select a day in the last 30 participant-local calendar dates, view records and due activities, return to today, continue an eligible mission, inspect weekly totals or open the monthly review. |
| Profile & Support | `worker-profile` | Edit name/timezone/recording language, use About You and target editors, inspect agreements, notifications and security, change or recover a PIN, read Terms/Privacy, submit support and read staff responses. |

### Nested views and parameters

The query parameters shown below identify records. Every production service derives the actor from the session. The public signup flow also includes the signed-in steps `/sites/jobs/signup/about-you`, `/sites/jobs/signup/next`, `/sites/jobs/signup/next-stage`, `/sites/jobs/signup/target-complete`, `/sites/jobs/signup/plan-complete`, `/sites/jobs/signup/setup-pin` and `/sites/jobs/signup/complete`.

| Purpose | Gateway view and parameters |
| --- | --- |
| Chapter, requirements and future preview | `level-details&level=level-1` through `level-5` |
| Demo mission, task, quiz, evidence and lesson | `mission-details&mission=<mission-id>&task=<task-id>` |
| Live training task / work task | `mission-details&reference=<application-reference>&activity=<progress-id>` or `mission-details&task=<assigned-task-id>` |
| Training plan, enrolment and daily activities | `my-onboarding&reference=<reference>`, `worker-training`, `my-day`, `my-work`, `worker-reports` |
| Practice and guidance history | `practice-room`, `worker-sia`, `mentor&reference=<reference>&thread=<uuid>` in live mode, `mentor&chat=<uuid>` in demo mode |
| Opportunity, application and offer | `opportunity-details&versionId=<id>`, `apply&versionId=<id>`, `my-applications&reference=<reference>`, `opportunity-agreement&reference=<reference>` |
| Opportunity workspace | `job-space&reference=<reference>&tab=<tab>` with authorized application, training, work, referral and earnings tabs |
| Enquiries, follow-ups and decisions | `admission-tracker&opportunity=<assignment-id>`, `my-leads`, `my-followups`, `lead-detail&leadId=<id>`, `admission-tracker&opportunity=<assignment-id>&admissionId=<id>` |
| Approved material | `worker-resources`, `worker-sops`, `worker-messages`, `work-sops`, `knowledge-detail&kind=<kind>&versionId=<id>&assignmentId=<id>` |
| Financial records | `worker-wallet&walletId=<id>&entryId=<id>`, `worker-incentives`, `worker-incentive-detail`, `worker-statements`, `worker-statement`, `worker-payouts`, `monthly-review&month=YYYY-MM` |
| Performance details | `worker-performance`, `worker-performance-detail`, `worker-performance-evidence`, `worker-pips`, `worker-pip`, `progress-30&day=YYYY-MM-DD` |
| Account and help | `worker-profile&section=edit` with sections for language, payout and security, `notifications&read=read` or `unread`, and `worker-help&topic=request` with chat, FAQs and tutorials |
| Search and legacy dashboard entry | `search&search=<term>`, `overview` |
| Staff only | Existing Boss/Office Admin gateway, Job Setup, training and finance management, publication controls, and `participant-support-queue` |
| Public and authentication pages | `/sites/jobs`, `/sites/jobs/signup` and its existing guided steps, `/sites/jobs/login`, `/sites/jobs/verify-email`, `/sites/jobs/activate-pin`, `/sites/jobs/reset-password`, `/sites/jobs/terms`, `/sites/jobs/privacy` |

## Data and administrative changes

- The live application reuses User, Person, portal sessions, recruitment, offers, acceptance history, training progress, task evidence, SIA runs, CRM admissions and finance tables. The Prisma schema and SQL migrations define these records in PostgreSQL.
- NiceJobsTrainingProgress has optional start and media checkpoint fields. NiceJobsPortalSetting holds future chapter copy and an optional support reviewer. NiceJobsSupportRequest stores participant requests, routing, response and status, with a unique per-owner submission key. Published job and incentive configurations retain their version boundaries. Existing records remain readable. The pre-existing configuration example in `server/.env.example` lists required service settings and the optional local Mentor model.
- The Boss can set the preferred support reviewer in the support queue. An empty reviewer uses the shared authorized queue. Responses and route changes are audited. Review access is checked on every read and write.
- Profile edits preserve registration consent, email identity and the separate introduction choice. PIN changes require a current authenticated portal session and current PIN, use Argon2 with the configured pepper, invalidate other sessions and cancel outstanding email challenges.
- Staff-controlled activation checks readiness, the issued offer version, explicit acceptance, independence and the published predecessor rule. Financial posting uses a separate authorized approval path. The participant form contract excludes reviewer verification, reversals and payouts.
- Calendar windows use the participant’s timezone. Demo incentive cycles are calendar months in Asia/Kolkata. Live policy versions specify effective dates, scopes and rules. Unpublished tiers above the final band are held for a rule, and unverified records contribute only to estimates.
- The personal plan and monthly target are available before an opportunity offer. The plan is stored against the participant. Opportunity acceptance, readiness and recorded performance remain independent events.

## Run the demo

Run these commands from the project root.

```sh
npm --prefix admin run seed:demo
npm --prefix admin run dev
```

Open [the local demo](http://127.0.0.1:3100/sites/jobs/gateway?demo=rahul). Choose **Level 2 · 1 verified admission** for Rahul’s ₹50,000 target and ₹8,000 verified demo entitlement. **Local demo · Scenario controls** switches all screens together. **Monthly Review → Start next month** preserves permanent training, unlocks, assignments and prior cycles. Scenario replacement affects only the current demo browser. See [the operator walkthrough](README.md) for independent local verification and reversal commands.

The typed `seed-data/nicejobs` catalog includes Rahul, both opportunities, five chapters, orientation and role-specific missions, task types, lessons, assessments, practice scripts, resource material and versioned agreements. The scenario engine constructs enquiries, applications, verification records, assignments, task progress, monthly cycles and incentive history. The twelve presets cover new registration, onboarding, orientation completion, partially completed training, one/two/three verified admissions, Nidus unlocked, both roles active, five verified, target achieved and the next month. The additional two flags contain configurable teasers only.

`admin/verify-participant.py` runs the Chromium smoke test against the loopback demo. It requires Selenium and a matching local Chromium/chromedriver. Run `python3 admin/verify-participant.py --screenshots admin/verification` while the demo is running.

## Journey and mission content

| Chapter | Participant's work | Completion or access |
| --- | --- | --- |
| 1 · Welcome to NICEJOBS | Introduction, profile, target, earning model and orientation assessment in the demo | Finish orientation to open the AIRA chapter. Live Today also resumes personal onboarding before an offer. |
| 2 · AIRA Startup Skool | Thirteen missions spanning the PBA program, advisor training, communication, rehearsal, agreement, enquiries, counselling, applications and three verified milestones | Demo Nidus eligibility requires mandatory readiness, accepted terms and three independently verified eligible AIRA admissions. |
| 3 · Nidus Academy | Twelve missions spanning defence career guidance, approved information, readiness, family conversations, agreement, candidate enquiries, counselling, applications and verified admissions | A participant can retain the AIRA assignment while activating Nidus. Each assignment has its own acceptance and readiness records. |
| 4 and 5 · Future opportunities | Staff-configurable preview cards | These chapters have no published duties, incentive terms or activation conditions. |

The demo catalog gives each mission stable identifiers, prerequisites, duration, required status, learning resources, task instructions, verification and completion criteria. Task progress supplies status and completion timestamps. Task types cover video, reading, quiz, rehearsal, evidence submission, enquiries, application tracking, independently verified admissions and agreement acceptance. Published production learning and work definitions govern live tasks. The optional self-guided exercise widget records its own device-local practice history.

## Verification and operating boundaries

| Check | Result |
| --- | --- |
| Full Vitest run | 201 passed in 48 suites |
| TypeScript | Server, client, admin and seed data checked |
| ESLint | Passed across the four project directories |
| Production build | Next.js 16.4.6, compiled and generated routes on Node.js 24.22.2 |
| Database integration | Run `npm run test:postgres` against a disposable database on local PostgreSQL. |
| Chromium | All 13 demo screens at three widths, five flag destinations, task completion, conversations, support, notifications, profile editing and monthly rollover |
| Firefox | All 13 production screens with a disposable signed-in participant, guest redirects, staff authorization, onboarding navigation and support persistence |

- The server test command runs the client and server Vitest suites. Separate TypeScript checks cover the server, client, admin and seed-data packages. The lint command checks all four directories.
- The database integration suite exercises registration, captured email challenge, six-digit PIN, sign-in and sign-out, ownership checks, profile changes, support request deduplication, rate limiting and transaction rollback. The same check exercises independent approval and posting across two eligible jobs. Four verified records reached ₹36,000. A verified refund and independently approved debit reduced that to ₹24,000. Replaying reconciliation left exactly five ledger entries.
- Domain tests cover prerequisites, training, verified admissions, reversals, cumulative tier boundaries through ten, unpublished bands, shared-opportunity restrictions, rollover, retained training, immutable agreement receipts and isolation of demo controls. Server-side authorization applies to direct activity, lesson-file, CRM and finance reads and to form submissions.
- Chromium exercises the 13 demo routes at 390, 768 and 1440 pixels, checks for horizontal overflow and checks the mobile navigation. The 768-pixel run requests reduced motion. Each flag reached its exact URL and heading. The AIRA task check started the task, saved notes, refreshed, submitted it and verified the completed status on both the task and mission screens.
- Firefox exercises the compiled production gateway with an isolated, authenticated account. Today opened the participant's actual onboarding step. Unassigned Learn withheld role-specific guides on list and direct access. A support submission persisted after reload and an independent database read found one open request belonging to the fixture, zero admissions and zero ledger entries. Mentor offered the same personal setup route as Today. Both direct role-specific practice links showed the general rehearsal to the unassigned account. Both staff destinations were denied. The production demo query respected the guest login boundary and the signed-in account.
- The live Practice Room selects its scripts using the participant’s authorized enrolments. General rehearsal is available before assignment. AIRA and Nidus have separate conversations, and a participant enrolled in both can switch between them. Mentor uses the same next activity as Today and My Earning Plan.
- The live mission list and daily guidance read work for all authorized active assignments. Task recommendations account for prerequisites, open blockers, start dates, permission to perform work and closed parent records. At equal urgency the Mentor favors a task in progress. Work counts use the participant’s local day. The regression suite covers multiple roles and complete enrollment and activity pagination.
- Chromium switched to the monthly target achieved preset and found five verified admissions and ₹50,000 on both Today and Earnings. Starting the next month reset the count and entitlement to zero and retained both accepted assignments. The historical month continued to show five admissions and ₹50,000. Switching to the new-month preset reproduced the result.
- Delivery to a real mailbox, an external CRM webhook, a real payout provider and a running local Mentor model require a configured environment. The email integration check uses captured delivery. Finance tests use disposable records. Mentor uses recorded guidance when the optional local model is unavailable. Its selection and error paths are covered using a controlled transport. Set `NICEJOBS_MENTOR_MODEL` to the installed Ollama model name to enable local ranking of authorized suggestions. Rehearsals use guided prompts and feedback.
- Before a production rollout, authorized operators must apply the PostgreSQL migrations, publish applicable job versions, agreements, learning, verified source rules and effective incentive policies, and confirm the configured provider integrations in staging. This work used development fixtures and disposable databases. Production configuration and rollout are pending operator actions.

### Visual verification

[Signed-in production-build Today, using a disposable account](verification/live-home.png) · [Demo desktop Today](verification/1440-home.png) · [Phone Today](verification/390-home.png) · [Tablet Today](verification/768-home.png) · [Japanese 3D journey](verification/1440-journey-map.png) · [Verified earnings](verification/1440-earnings-overview.png) · [30-day calendar](verification/1440-progress-30.png)

## Implementation file index

The source index below covers the files touched during the participant implementation and its verification. The project also reuses the existing landing page, gateway, authentication, media, CRM, finance and 3D scenery assets. Build output and local database fixtures are omitted.

| Project directory | Files |
| --- | --- |
| `admin` | `README.md`, `package.json`, `participant-implementation.md`, `review-demo.ts`, `review-workspace.ts`, `scenario-controls.tsx`, `verify-participant.py` |
| `client` | `next.config.ts` |
| `client/src/app/app/nicejobs` | `admission-calculator.tsx`, `applicant-sia-guide.tsx`, `content-preview.tsx`, `dashboard-header-tools.tsx`, `dashboard-shell.tsx`, `dashboard-sidebar.module.css`, `employee-form.tsx`, `finance-policy-form.tsx`, `journey-flags.tsx`, `journey-garden-flags.ts`, `journey-map-view.tsx`, `journey-publication-form.tsx`, `journey-terrain.ts`, `lesson-checkpoint.tsx`, `monthly-target-form.tsx`, `opportunity-editor.tsx`, `overview-journey-missions.tsx`, `overview-opportunity-practice.tsx`, `overview.module.css`, `participant-account-form.tsx`, `resource-share.tsx` |
| `client/src/lib` | `nicejobs-control-navigation.ts`, `nicejobs-dashboard.ts`, `overview-navigation.ts`, `participant-calendar.ts` |
| `seed-data/nicejobs` | `agreements.ts`, `catalog.ts`, `engine.ts`, `enquiries.ts`, `participant-activity.ts`, `policy.ts`, `scenarios.ts` |
| `server` | `package.json` |
| `server/controllers/forms` | `application.ts`, `ecosystem.ts`, `initial-earning-plan.ts`, `monthly-target.ts`, `participant-account.ts`, `portal-setting.ts`, `workforce.ts` |
| `server/models/prisma` | `schema.prisma` |
| `server/routes` | `forms.ts` |
| `server/scripts` | `test-postgres.ts`, `test-participant-finance.ts` |
| `server/services/account` | `preferences.ts` |
| `server/services/auth` | `jobs-pin-activation.ts` |
| `server/services/demo` | `participant-command.ts`, `storage.ts`, `workspace-label.ts` |
| `server/services/nicejobs` | `applications.ts`, `candidate-about-you.ts`, `content-files.ts`, `daily-mentor.ts`, `employee-input.ts`, `employee.ts`, `finance-access.ts`, `finance-input.ts`, `finance.ts`, `future-chapters.ts`, `independent-review.ts`, `initial-earning-plan.ts`, `journey-profile.ts`, `knowledge-input.ts`, `knowledge.ts`, `lead-input.ts`, `leads.ts`, `level-eligibility.ts`, `money.ts`, `monthly-incentive-rule.ts`, `monthly-incentive.ts`, `monthly-target-history.ts`, `offer-acceptance.ts`, `onboarding.ts`, `opportunity-configuration.ts`, `overview-progress.ts`, `participant-account.ts`, `participant-journey-read.ts`, `participant-lead-assignments.ts`, `participant-levels.ts`, `participant-practice.ts`, `participant-work.ts`, `programme-checklist.ts`, `qualifying-admissions.ts`, `recruitment.ts`, `referrals.ts`, `source-events.ts` |
| `server/services/sia` | `input.ts`, `participant-answer.ts`, `service.ts`, `worker-context.ts` |
| `server/tests` | `nicejobs-about-you-save.test.ts`, `nicejobs-demo-engine.test.ts`, `nicejobs-demo-isolation.test.ts`, `nicejobs-journey-publication.test.ts`, `nicejobs-learning-resource-gate.test.ts`, `nicejobs-mentor-answer.test.ts`, `nicejobs-monthly-incentive.test.ts`, `nicejobs-overview-progress.test.ts`, `nicejobs-participant-crm.test.ts`, `nicejobs-participant-experience.test.ts`, `nicejobs-participant-levels.test.ts`, `nicejobs-participant-practice.test.ts`, `nicejobs-participant-work.test.ts`, `nicejobs-payment-evidence.test.ts`, `participant-learning-library.test.ts` |
| `server/view-actions` | `demo.ts`, `participant-account.ts`, `portal-setting.ts`, `ssr-function.ts` |
| `server/views/app/nicejobs` | `admissions-review.tsx`, `boss-job-setup.tsx`, `boss-workspace.tsx`, `candidate-space.tsx`, `demo-admissions.tsx`, `demo-dashboard.tsx`, `demo-finance.tsx`, `demo-journey.tsx`, `demo-mission-detail.tsx`, `demo-opportunity-hub.tsx`, `demo-participant-activity.tsx`, `employee-workspace.tsx`, `explore-opportunities.tsx`, `finance-workspace.tsx`, `job-space.tsx`, `knowledge-workspace.tsx`, `lead-workspace.tsx`, `overview-journey.tsx`, `overview-opportunity-training.tsx`, `overview-opportunity.tsx`, `overview-profile.tsx`, `overview-progress.tsx`, `overview-support.tsx`, `participant-calendar.tsx`, `participant-dashboard.tsx`, `participant-levels.tsx`, `participant-mentor.tsx`, `share-resources.tsx`, `statement-download.tsx`, `support-requests.tsx` |
| `server/views/sites/[site]/signup/next-stage` | `page.tsx` |
| `server/views/sites/[site]/signup/plan-complete` | `page.tsx` |
| `server/views/sites/[site]/signup/target-complete` | `page.tsx` |
