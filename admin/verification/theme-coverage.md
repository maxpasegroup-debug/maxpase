# NiceJobs theme coverage

11 December 2026 · Participant, staff and public workspaces

[Registration introduction, player and completion QA](registration-introduction-qa.md)

[Participant and admin sign-in and staff activation QA](account-access-qa.md)

[Latest workspace redesign, route matrix, test results and changed files](workspace-completion-qa.md)

[My Earning Plan, 30-Day Progress and Monthly Review QA](participant-planning-qa.md) · [Opportunities, Opportunity Details and Opportunity Agreement QA](participant-opportunities-qa.md) · [Level Details, Mission Details and My Training QA](participant-training-qa.md) · [Today, My Journey and My Missions QA](participant-journey-qa.md)

[Participant earning-plan QA](earning-plan-qa.md) · [Post-signup application and approval QA](application-onboarding-qa.md) · [Registration account QA](registration-account-qa.md) · [Account recovery QA](account-recovery-qa.md) · [Batch 8 verification](batch-8-report.md) · [Batch 7 verification](batch-7-report.md) · [Batch 6 verification](batch-6-report.md) · [Batch 5 verification](batch-5-report.md) · [Batch 4 verification](batch-4-report.md) · [Batch 3 verification](batch-3-report.md) · [Batch 2 verification](batch-2-report.md) · [Batch 1 verification](batch-1-report.md) · [Redesign candidates, priorities and approval batches](redesign-audit.md) · [Phase 3 browser results and files](phase-3-report.md)

**Done** means the named acceptance check passed. **Partial** means the surface exists and still needs at least one theme, state, keyboard or responsive check. **Not themed** means the requested visual treatment is missing or uses a separate palette. A successful build or a previously tested workflow alone does not qualify a whole page as Done.


## Audit findings in priority order

| Priority | Finding and impact | Work item |
| --- | --- | --- |
| 1 | The public login and the homepage share the landing layout. A change to their common wrapper could alter the public homepage. | Scope phase 3 styles to the auth form or account drawer. Keep the homepage, its layout, fonts, header, carousel and footer outside the design changes. |
| 1 | At baseline the 404 used the framework default. The branded 404 is now verified. Some access-denied states still use individual workspace messages. | Define recovery presentation for browser views in phase 3. Preserve HTTP status, API responses and existing access checks. |
| 1 | Admin report tables previously needed horizontal scrolling on a 360px phone. Shared admin buttons and tabs measured 32–42px. | Phone report cards, 44px controls and both old Mentor bookmarks passed the phase 2 checks below. |
| 2 | Global NiceJobs styles, the admin shell, the registration flow and individual CSS modules have their own color and sizing values. | Extend the existing theme at each route boundary. Map text and icons for applied, shortlisted, assigned, pending, paid and rejected against real statuses. |
| 2 | The finance correction form routes amount errors to a form-level alert. Forms, tables and menus have multiple implementations. | Check inline errors, focus, preserved input and pending buttons per form. Preserve record sorting, pagination, scope and native validation as components converge. |
| 2 | Verification emails and the offer attachment previously used separate palettes. Both now use shared document-theme values. | Use email-safe literal values generated from the chosen tokens and verify the HTML and printed output in phase 3. |
| 3 | Some account appearance transitions use a spring and a 420ms transition. Charts, uploads, pickers, pagination and status colors still need consistency checks. | Apply the requested motion and accessibility checks to each approved non-landing surface. |

## Existing foundations

The app uses Next.js App Router, React, TypeScript, CSS Modules, Tailwind and HeroUI. The server renders workspace views and applies authorization. The shared components include Form, TextField, ChoiceField, SubmitButton, ConfirmationForm, Feedback, loading skeletons and records tables. The existing admin console has both light and dark themes.

The public routes serve visitors and registering applicants. Participant navigation branches for applicants, selected candidates and active workers. The admin console derives its destinations from staff permissions and organization scope, including directors and group executives. Multiple workspaces share a URL and select the visible screen through the view query parameter.


## Phase 2 browser checks

| Check | Status | Evidence |
| --- | --- | --- |
| Admin Mentor removal | Done | Resources and workspace search omit the scenario editor. Both former admin bookmarks open Operations overview. A saved Mentor report filter opens the active reports and period comparison. The downloaded CSV contains the comparison data and omits Mentor usage. |
| Shared admin actions and status tabs | Done | At 360, 768, 1024 and 1440px the visible pin, compose action and message status tabs measured 44px high. ArrowRight moved focus from All messages to Drafts. |
| Contrast of New message | Done | The button text measured 5.29 to 1 in both existing admin themes. |
| Phone report cards and desktop report tables | Done | At 360px the first report occupied the width of its container. At 1440px it used native table rows. The tested report, onboarding and communications pages all fit the four viewports. |
| Unpublish confirmation and cancel | Done | The dialog named the action. One scripted dismissal timed out. A repeat using a pointer click on Cancel closed the dialog and preserved the published introduction. |
| Full platform responsive and accessibility review | Partial | These results cover three admin screens and selected controls. Other data states, individual forms, touch target widths, focus order, remaining contrast pairs and the screen-reader pass are still open. |

## Phase 2 build and regression results

The production build completed compilation, TypeScript checking and page generation. Project-wide lint passed. All 386 tests across 78 files passed. The new routing test covers both retired admin links and the participant destination at that checkpoint.

## Phase 2 changed files

The list uses the working tree at the start of phase 2 as its baseline.

| Change | File |
| --- | --- |
| Added | [admin/verification/theme-coverage.md](../../admin/verification/theme-coverage.md) |
| Updated | [client/src/app/app/nicejobs/admin-management.module.css](../../client/src/app/app/nicejobs/admin-management.module.css) |
| Updated | [client/src/app/app/nicejobs/communications.module.css](../../client/src/app/app/nicejobs/communications.module.css) |
| Updated | [client/src/app/app/nicejobs/director-shell.module.css](../../client/src/app/app/nicejobs/director-shell.module.css) |
| Updated | [client/src/app/app/nicejobs/intro-video-settings.tsx](../../client/src/app/app/nicejobs/intro-video-settings.tsx) |
| Removed | `client/src/app/app/nicejobs/mentor-scenario-editor.tsx` |
| Removed | `client/src/app/app/nicejobs/mentor-scenario-form.tsx` |
| Removed | `client/src/app/app/nicejobs/mentor-scenarios.module.css` |
| Updated | [client/src/components/ui/confirmation-form.tsx](../../client/src/components/ui/confirmation-form.tsx) |
| Updated | [client/src/lib/nicejobs-control-navigation.ts](../../client/src/lib/nicejobs-control-navigation.ts) |
| Updated | [server/tests/nicejobs-admin-gateway.test.ts](../../server/tests/nicejobs-admin-gateway.test.ts) |
| Removed | `server/tests/nicejobs-mentor-workspace.test.ts` |
| Updated | [server/views/app/nicejobs/analytics-workspace.tsx](../../server/views/app/nicejobs/analytics-workspace.tsx) |
| Updated | [server/views/app/nicejobs/analytics.module.css](../../server/views/app/nicejobs/analytics.module.css) |
| Updated | [server/views/app/nicejobs/boss-workspace.tsx](../../server/views/app/nicejobs/boss-workspace.tsx) |
| Removed | `server/views/app/nicejobs/mentor-workspace.tsx` |

## Public routes, account flows and error boundaries

Paths use the local /sites/jobs prefix. The bare homepage is excluded from redesign and listed for inventory. Shared account controls opened from the landing layout stay in the checklist for use on the dedicated account routes.

| Path or state | Status | Implementation or remaining check |
| --- | --- | --- |
| `/sites/jobs` | Done | Scope check. The landing screen is excluded from redesign. |
| `/sites/jobs/login` | Done | Valid, incorrect, suspended and deactivated sign-in, submission feedback, keyboard order and four widths passed in Chrome. [Account access QA](account-access-qa.md) [Entry](../../client/src/app/sites/%5Bsite%5D/%28landing%29/login/page.tsx) |
| `/sites/jobs/activate` | Done | Invalid link and email-invitation layouts, mismatched PIN validation, input retention and error recovery passed. The local staff fixture completed activation through the service. Browser checks passed for both invitation methods, including recovery after a failed mobile delivery and activation with the replacement code. [Account access QA](account-access-qa.md) [Workspace QA](workspace-completion-qa.md) |
| `/sites/jobs/activate-pin` | Done | Legacy email sign-in, email code, restart, phone setup, PIN mismatch, visibility toggle and successful return to sign-in passed. Light and dark at four widths. [Browser checks and email test setup](account-recovery-qa.md) |
| `/sites/jobs/admin` | Partial | Sign-in layout, mobile navigation, search dialog and authenticated director destinations passed. A freshly activated administrator signed in and reached Overview. [Account access QA](account-access-qa.md) Granular permissions are tracked under staff destinations. [Workspace QA](workspace-completion-qa.md) |
| `/sites/jobs/aira/apply` | Done | Required fields, consent, invalid referral and the successful fictional application receipt passed. [Workspace QA](workspace-completion-qa.md) |
| `/sites/jobs/contact` | Done | The redirect points to the home contact section. [Workspace QA](workspace-completion-qa.md) |
| `/sites/jobs/gateway` | Done | Signed-in and demo participant destinations use the themed shell. The named route checks appear in the participant inventory. [Workspace QA](workspace-completion-qa.md) |
| `/sites/jobs/legacy-recovery` | Done | Code request, restart, linked confirmation error and password reset completion passed. Light and dark at four widths. [Browser checks and email test setup](account-recovery-qa.md) |
| `/sites/jobs/opportunities` | Done | Exact job-code search, filtered empty state and clearing the filter passed in both appearances at four widths. [Workspace QA](workspace-completion-qa.md) |
| `/sites/jobs/privacy` | Done | All links were reachable by Tab. Both appearances fit four widths. [Workspace QA](workspace-completion-qa.md) |
| `/sites/jobs/reset-password` | Done | Code request, preserved input after an invalid code, successful PIN change and the reported service-outage alert passed. Light and dark at four widths. [Browser checks and email test setup](account-recovery-qa.md) |
| `/sites/jobs/signup/about-you` | Done | Application profile, draft, answer review and post-approval profile submission. [Verification](application-onboarding-qa.md) |
| `/sites/jobs/signup/complete` | Done | Document review, consent, two-minute approval, historical decisions and confirmation. [Verification](application-onboarding-qa.md) |
| `/sites/jobs/signup/introduction` | Done | Language selection, playback, retry, replay, partial and verified completion, and both paths to registration passed in Chrome. [Introduction QA](registration-introduction-qa.md) |
| `/sites/jobs/signup/next` | Done | Opportunity introduction, role notices and keyboard continuation to goal setup. [Browser checks](earning-plan-qa.md) |
| `/sites/jobs/signup/next-stage` | Done | Goal adjustment, required inputs, daily time validation, preserved answers after a failed save and edit after saving. [Browser checks](earning-plan-qa.md) |
| `/sites/jobs/signup` | Done | Introduction handoff, validated name and mobile fields, Back navigation, consent, email signup and local PIN signup. [Registration UI and browser checks](registration-account-qa.md) |
| `/sites/jobs/signup/plan-complete` | Done | Saved-plan receipt and keyboard navigation to Today. [Browser checks](earning-plan-qa.md) |
| `/sites/jobs/signup/setup-pin` | Done | Verification gate, matching PINs, keyboard progression, versioned consent and return to the authenticated application. [Registration UI and browser checks](registration-account-qa.md) |
| `/sites/jobs/signup/target-complete` | Done | Personal plan, accepted-offer terms, daily activities, unavailable reference and saving each plan. [Browser checks](earning-plan-qa.md) |
| `/sites/jobs/terms` | Done | All links were reachable by Tab. Both appearances fit four widths. [Workspace QA](workspace-completion-qa.md) |
| `/sites/jobs/verify-email` | Done | Single-use code and email link, error feedback, edit, failed delivery, resend and reload. [Registration UI and browser checks](registration-account-qa.md) |
| 403 access denied | Partial | Staff access errors use a themed notice and return action. Participant denial branches and individual grants need fixture-based verification. |
| 404 missing page | Done | Branded heading and home link at four widths. Missing browser URLs at the root and under /sites/jobs returned HTTP 404. [Page](../../client/src/app/not-found.tsx) |
| app/nicejobs/error.tsx | Done | Isolated route component rendered and passed the four-width light/dark check, including announcements and reduced motion for loading. [Workspace QA](workspace-completion-qa.md) |
| app/nicejobs/loading.tsx | Done | Isolated route component rendered and passed the four-width light/dark check, including announcements and reduced motion for loading. [Workspace QA](workspace-completion-qa.md) |
| error.tsx | Done | Isolated route component rendered and passed the four-width light/dark check, including announcements and reduced motion for loading. [Workspace QA](workspace-completion-qa.md) |
| global-error.tsx | Partial | Verify the 500 or local recovery presentation, keyboard focus and retry. [Boundary](../../client/src/app/global-error.tsx) |
| sites/jobs/admin/error.tsx | Done | Isolated route component rendered and passed the four-width light/dark check, including announcements and reduced motion for loading. [Workspace QA](workspace-completion-qa.md) |
| sites/jobs/gateway/error.tsx | Done | Isolated route component rendered and passed the four-width light/dark check, including announcements and reduced motion for loading. [Workspace QA](workspace-completion-qa.md) |
| sites/jobs/gateway/loading.tsx | Done | Isolated route component rendered and passed the four-width light/dark check, including announcements and reduced motion for loading. [Workspace QA](workspace-completion-qa.md) |
| sites/jobs/opportunities/loading.tsx | Done | Isolated route component rendered and passed the four-width light/dark check, including announcements and reduced motion for loading. [Workspace QA](workspace-completion-qa.md) |
| sites/jobs/signup/error.tsx | Done | Isolated route component rendered and passed the four-width light/dark check, including announcements and reduced motion for loading. [Workspace QA](workspace-completion-qa.md) |
| sites/jobs/signup/loading.tsx | Done | Isolated route component rendered and passed the four-width light/dark check, including announcements and reduced motion for loading. [Workspace QA](workspace-completion-qa.md) |

## Participant destinations

A Done entry for a rendered route covers its observed data state and responsive layout. Populated, permission-dependent and failure variants have separate evidence where exercised. Each view below belongs to the participant gateway. Demo versions use the same entries where applicable. Detail views also require a record. Review the empty, unavailable and populated variants within the indicated phase.

| View | Screen | Status | Phase |
| --- | --- | --- | --- |
| `admission-tracker` | My Admissions | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 5 |
| `apply` | Available jobs and start application | Done · [Batch 1 UI checks](batch-1-report.md) | 4 |
| `earnings-overview` | My Earnings | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 5 |
| `home` | Today | Done · [Participant workspace checks](participant-journey-qa.md) | 4 |
| `programs` | Programs, participant workspace | Done · [Batch 8 UI checks](batch-8-report.md) | 5 |
| `projects` | Projects, participant workspace | Done · [Batch 8 UI checks](batch-8-report.md) | 5 |
| `tasks` | Tasks, participant workspace | Done · [Batch 8 UI checks](batch-8-report.md) | 5 |
| `goals` | Goals, participant workspace | Done · [Batch 8 UI checks](batch-8-report.md) | 5 |
| `job-space` | Job space | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 4 |
| `journey-map` | My Journey | Done · [Participant workspace checks](participant-journey-qa.md) | 4 |
| `knowledge-detail` | Knowledge detail | Done · [Batch 7 UI checks](batch-7-report.md) | 3 |
| `lead-detail` | Lead detail | Done · [Batch 5 UI checks](batch-5-report.md) | 5 |
| `level-details` | Level details | Done · [Training screen checks](participant-training-qa.md) | 4 |
| `mission-details` | Mission details | Done · [Training screen checks](participant-training-qa.md) | 4 |
| `missions` | My Missions | Done · [Participant workspace checks](participant-journey-qa.md) | 4 |
| `monthly-review` | Monthly review | Done · [Participant planning QA](participant-planning-qa.md) | 5 |
| `my-applications` | My Applications, draft and submitted detail | Done · [Batch 1 UI checks](batch-1-report.md) | 4 |
| `my-day` | My day | Done · [Batch 3 UI checks](batch-3-report.md) | 5 |
| `my-followups` | Follow-up queue | Done · [Batch 5 UI checks](batch-5-report.md) | 5 |
| `my-leads` | My leads | Done · [Batch 5 UI checks](batch-5-report.md) | 5 |
| `my-onboarding` | My enrollments and enrollment detail | Done · [Batch 2 UI checks](batch-2-report.md) | 4 |
| `my-work` | My work | Done · [Batch 3 UI checks](batch-3-report.md) | 5 |
| `notifications` | Notifications | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 3 |
| `opportunities` | Opportunities | Done · [Opportunity screen checks](participant-opportunities-qa.md) | 4 |
| `opportunity-agreement` | Opportunity agreement | Done · [Opportunity screen checks](participant-opportunities-qa.md) | 4 |
| `opportunity-details` | Opportunity Details | Done · [Opportunity screen checks](participant-opportunities-qa.md) | 4 |
| `overview` | Today alias | Done · [Participant workspace checks](participant-journey-qa.md) | 4 |
| `practice-room` | Practice room | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 4 |
| `progress-30` | 30-Day Progress | Done · [Participant planning QA](participant-planning-qa.md) | 5 |
| `search` | Search | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 3 |
| `share-resources` | Share & Resources | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 3 |
| `training-resources` | My Training | Done · [Training screen checks](participant-training-qa.md) | 4 |
| `vision` | My Earning Plan | Done · [Participant planning QA](participant-planning-qa.md) | 5 |
| `work-sops` | Work sops | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 5 |
| `worker-help` | Worker help | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 3 |
| `worker-incentive-detail` | Worker incentive detail | Done · [Batch 4 UI checks](batch-4-report.md) | 5 |
| `worker-incentives` | Worker incentives | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 5 |
| `worker-messages` | Worker messages | Done · [Batch 7 UI checks](batch-7-report.md) | 3 |
| `worker-payouts` | Worker payouts | Done · [Batch 4 UI checks](batch-4-report.md) | 5 |
| `worker-performance` | Worker performance | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 5 |
| `worker-performance-detail` | Worker performance detail | Done · [Batch 6 UI checks](batch-6-report.md) | 5 |
| `worker-performance-evidence` | Worker performance evidence | Done · [Batch 6 UI checks](batch-6-report.md) | 5 |
| `worker-pip` | Worker improvement plan | Done · [Batch 6 UI checks](batch-6-report.md) | 5 |
| `worker-pips` | Worker pips | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 5 |
| `worker-profile` | Profile & Support | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 3 |
| `worker-reports` | Worker reports | Done · [Batch 3 UI checks](batch-3-report.md) | 5 |
| `worker-resources` | Worker resources | Done · [Batch 7 UI checks](batch-7-report.md) | 3 |
| `worker-sops` | Worker sops | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 5 |
| `worker-statement` | Worker statement | Done · [Batch 4 UI checks](batch-4-report.md) | 5 |
| `worker-statements` | Worker statements | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 5 |
| `worker-training` | Worker training | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) | 4 |
| `worker-wallet` | Worker wallet | Done · [Batch 4 UI checks](batch-4-report.md) | 5 |

## Admin destinations

The route matrix covers authenticated director pages, including empty and selection-required states. Submit, export, confirmation and permission variants are tracked independently.

The live navigation registry supplies the workspace names. Detail views inherit their parent workspace. Verify authorized filters, record actions, confirmation, empty/error states and keyboard use during phase 6. Only the narrower phase 2 checks above are complete.

| Workspace or detail | View | Status |
| --- | --- | --- |
| Overview | `office-admin` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Search records | `admin-search` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| My notifications | `admin-notifications` | Done · [Batch 7 UI checks](batch-7-report.md) |
| Staff access | `staff-access` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Organization directory | `founder-companies` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Products and programmes | `founder-programmes` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Participant communications | `admin-communications` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Content library | `content-management` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Set up launch jobs | `job-setup` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Journey and missions | `programme-management` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Job postings | `templates` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Draft opportunities | `drafts` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Published opportunities | `published` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Incentive rules | `finance-policies` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Incentive decisions | `finance-incentives` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Wallets | `finance-wallets` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Settlement reviews | `finance-settlements` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Statements | `finance-statements` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Corrections | `finance-adjustments` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Payout intents | `finance-payouts` | Done · [Batch 4 UI checks](batch-4-report.md) |
| Onboarding Management | `registration-review` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Registered participants | `registered-participants` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Participant support | `participant-support-queue` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| People and goals | `active-workforce` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Monthly activity plans | `monthly-activity-plans` | Done · [Batch 3 UI checks](batch-3-report.md) |
| Orientation and OJT | `onboarding` | Done · [Batch 2 UI checks](batch-2-report.md) |
| Training | `training-management` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Assigned training reviews | `my-reviews` | Done · [Batch 2 UI checks](batch-2-report.md) |
| Ready for activation | `activation` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Leads and follow-ups | `lead-pool` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Improvement plans | `pips` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Applications and offers | `applications` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Admission verification | `admissions` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Reconciliation exceptions | `finance-exceptions` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Analytics and reports | `admin-reports` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Audit history | `admin-audit` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Needs attention | `workforce-command` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Performance and reports | `performance` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Exceptions and ownership | `workforce-exceptions` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| System and launch readiness | `boss-system` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Introduction media | `intro-video` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Reviewed workflows | `automation-workflows` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Execution history | `automation-runs` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Detail or alias of `active-workforce` | `worker-detail` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Detail or alias of `lead-pool` | `lead-detail` | Done · [Batch 5 UI checks](batch-5-report.md) |
| Detail or alias of `lead-pool` | `lead-policies` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Detail or alias of `performance` | `performance-detail` | Done · [Batch 6 UI checks](batch-6-report.md) |
| Detail or alias of `performance` | `performance-frameworks` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Detail or alias of `performance` | `performance-evidence` | Done · [Batch 6 UI checks](batch-6-report.md) |
| Detail or alias of `pips` | `pip-detail` | Done · [Batch 6 UI checks](batch-6-report.md) |
| Detail or alias of `content-management` | `knowledge-detail` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Detail or alias of `finance-incentives` | `finance-incentive-detail` | Done · [Batch 4 UI checks](batch-4-report.md) |
| Detail or alias of `finance-statements` | `finance-statement` | Done · [Batch 4 UI checks](batch-4-report.md) |
| Detail or alias of `finance-wallets` | `finance-ledger` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Detail or alias of `automation-workflows` | `automation-detail` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |
| Detail or alias of `active-workforce` | `workforce` | Done · [rendered route and responsive checks](workspace-completion-qa.md#route-matrix) |

## Messages and documents

| Surface | Status | Remaining checks |
| --- | --- | --- |
| Sign-in verification HTML email | Done | The verification template uses the shared document palette and type. Four browser widths and offline Thunderbird rendering passed. [Native previews](verification-mail-client.png) [Template](../../server/services/auth/resend-otp.ts) |
| Registration and email verification HTML email | Done | The verification template uses the shared document palette and type. Four browser widths and offline Thunderbird rendering passed. [Native previews](verification-mail-client.png) [Template](../../server/services/auth/resend-otp.ts) |
| Password recovery HTML email | Done | The verification template uses the shared document palette and type. Four browser widths and offline Thunderbird rendering passed. [Native previews](verification-mail-client.png) [Template](../../server/services/auth/resend-otp.ts) |
| PIN recovery HTML email | Done | The verification template uses the shared document palette and type. Four browser widths and offline Thunderbird rendering passed. [Native previews](verification-mail-client.png) [Template](../../server/services/auth/resend-otp.ts) |
| Staff invitation and activation HTML email | Done | The verification template uses the shared document palette and type. Four browser widths and offline Thunderbird rendering passed. [Native previews](verification-mail-client.png) [Template](../../server/services/auth/resend-otp.ts) |
| PIN changed notice | Done | Plain-text delivery. Reviewed the source text, product name and recovery or document instructions. [Message](../../server/services/auth/resend-otp.ts) |
| Registration approval email | Done | Plain-text delivery. Reviewed the source text, product name and recovery or document instructions. [Message](../../server/services/nicejobs/registration-email.ts) |
| Issued offer email | Done | Plain-text delivery. Reviewed the source text, product name and recovery or document instructions. [Message](../../server/services/nicejobs/offer-email.ts) |
| Accepted agreement email | Done | Plain-text delivery. Reviewed the source text, product name and recovery or document instructions. [Message](../../server/services/nicejobs/offer-email.ts) |
| Offer and accepted agreement attachment, HTML and printed PDF | Done | The two sample documents fit four browser widths, each printed to four A4 pages and retained all policy sections. [Workspace QA](workspace-completion-qa.md) |
| Admin communications inbox, folders, compose and preview | Partial | The composer and its return link passed. Scheduling, archived and expired detail variants still need record-specific checks. [Workspace QA](workspace-completion-qa.md) |
| Participant messages and message detail | Done | Read status, version acknowledgement, archive and return to the filtered inbox. [Batch 7 checks](batch-7-report.md) |
| Participant notification centre | Done | Empty, unread, read and source navigation passed across both appearances. [Workspace QA](workspace-completion-qa.md) |

## Shared controls and data states

| Control or behavior | Status | Remaining checks |
| --- | --- | --- |
| Buttons, inputs and labels | Partial | Finish sizing, focus, inline validation and pending states across the route families. |
| Dropdowns and country selector | Partial | Introduction language selection, Escape, focus restoration and option target sizes passed. Other selectors remain open. [Introduction QA](registration-introduction-qa.md) |
| Cards, badges and status indicators | Partial | Map each supported domain status to text, an optional icon and existing theme colors. |
| Charts and tooltips | Partial | Check legends, gridlines, focus or text alternatives, amounts, dates and dark mode in the KPI and earnings charts. |
| Date and month pickers | Partial | Check native date fields, report range filters and month selectors with keyboard and touch. |
| Pagination and filters | Partial | Check cursor links, active filters, reset and back navigation with empty and multi-page results. |
| File uploads and previews | Partial | Check file picker labels, upload progress, validation, failure and success feedback. |
| Toasts and inline feedback | Partial | Check announcements, contrast, dismissal and reduced motion. |
| Skeletons, empty, error and success states | Partial | Exercise all four in each data workspace with role-appropriate fixtures. |
| Modals, drawers and navigation | Partial | Check entry, focus containment, escape, close and restoration for each listed implementation. |
| Motion | Partial | Verify 150–250ms ease-out, button press, card hover, progress, first-load stagger and the reduced-motion path. |
| Theme tokens and duplicate styles | Partial | Consolidate remaining local font, color, shadow, radius and spacing values as each route family is approved. |

## Forms, tables and overlays by implementation

This source index lists JSX form, table, modal, drawer and popup declarations and calls to the table and confirmation wrappers. Repeated records use one entry for their renderer. Each source link identifies an individual instance in the current revision. Native select menus, tooltips, file inputs and date controls are tracked in the shared-control section.


<details>
<summary>Modal (6)</summary>

| Component and location | Status | Element |
| --- | --- | --- |
| [DashboardHeaderTools · dashboard-header-tools L81](../../client/src/app/app/nicejobs/dashboard-header-tools.tsx#L81) | Partial | Modal |
| [DirectorWorkspaceMenu · director-workspace-menu L76](../../client/src/app/app/nicejobs/director-workspace-menu.tsx#L76) | Done | Keyboard opening, Escape and focus restoration. [Workspace QA](workspace-completion-qa.md) |
| [DirectoryDelete · directory-delete L29](../../client/src/app/app/nicejobs/directory-delete.tsx#L29) | Partial | Modal |
| [AddBusinessArea · job-draft-fields L30](../../client/src/app/app/nicejobs/job-draft-fields.tsx#L30) | Partial | Modal |
| [AppearanceProvider · appearance L110](../../client/src/components/ui/appearance.tsx#L110) | Partial | Modal |
| [ConfirmationForm · confirmation-form L49](../../client/src/components/ui/confirmation-form.tsx#L49) | Partial | Modal |

</details>

<details>
<summary>Drawer (3)</summary>

| Component and location | Status | Element |
| --- | --- | --- |
| [DashboardShell · dashboard-shell L86](../../client/src/app/app/nicejobs/dashboard-shell.tsx#L86) | Done | Mobile opening, Escape and focus restoration. [Workspace QA](workspace-completion-qa.md) |
| [DirectorWorkspaceShell · director-workspace-shell L231](../../client/src/app/app/nicejobs/director-workspace-shell.tsx#L231) | Done | Mobile opening, Escape and focus restoration. [Workspace QA](workspace-completion-qa.md) |
| [AccountDrawer · account-drawer L40](../../client/src/app/sites/jobs-ui/account-drawer.tsx#L40) | Partial | Drawer |

</details>

<details>
<summary>Popover or menu (8)</summary>

| Component and location | Status | Element |
| --- | --- | --- |
| [DashboardActions · dashboard-actions L10](../../client/src/app/app/nicejobs/dashboard-actions.tsx#L10) | Partial | Popover |
| [DashboardHeaderTools · dashboard-header-tools L39](../../client/src/app/app/nicejobs/dashboard-header-tools.tsx#L39) | Partial | Popover |
| [DashboardHeaderTools · dashboard-header-tools L60](../../client/src/app/app/nicejobs/dashboard-header-tools.tsx#L60) | Done | Keyboard opening, Escape and focus restoration. [Workspace QA](workspace-completion-qa.md) |
| [DirectorHelp · director-workspace-menu L99](../../client/src/app/app/nicejobs/director-workspace-menu.tsx#L99) | Done | Keyboard opening, Escape and focus restoration. [Workspace QA](workspace-completion-qa.md) |
| [DirectorAccountMenu · director-workspace-menu L126](../../client/src/app/app/nicejobs/director-workspace-menu.tsx#L126) | Partial | Dropdown |
| [RailGroup · director-workspace-shell L48](../../client/src/app/app/nicejobs/director-workspace-shell.tsx#L48) | Partial | Popover |
| [OverviewMonthPicker · overview-progress-month L14](../../client/src/app/app/nicejobs/overview-progress-month.tsx#L14) | Done | Opened by keyboard, changed year and selected a historical month in both appearances at four widths. [Month picker checks](participant-planning-qa.md) |
| [LandingHeader · landing-header L63](../../client/src/app/sites/jobs-ui/landing-header.tsx#L63) | Partial | Dropdown |

</details>

<details>
<summary>Confirmation form (8)</summary>

| Component and location | Status | Element |
| --- | --- | --- |
| [ApplicationCommand · application-form L21](../../client/src/app/app/nicejobs/application-form.tsx#L21) | Partial | ConfirmationForm |
| [IntroVideoSettings · intro-video-settings L45](../../client/src/app/app/nicejobs/intro-video-settings.tsx#L45) | Partial | ConfirmationForm |
| [IntroVideoSettings · intro-video-settings L49](../../client/src/app/app/nicejobs/intro-video-settings.tsx#L49) | Partial | ConfirmationForm |
| [JobForm · job-form L12](../../client/src/app/app/nicejobs/job-form.tsx#L12) | Partial | ConfirmationForm |
| [MonthlyActivityForm · monthly-activity-form L30](../../client/src/app/app/nicejobs/monthly-activity-form.tsx#L30) | Done · Batch 3 UI | ConfirmationForm |
| [OnboardingCommand · onboarding-form L46](../../client/src/app/app/nicejobs/onboarding-form.tsx#L46) | Partial | ConfirmationForm |
| [RecruitmentCommand · recruitment-command L33](../../client/src/app/app/nicejobs/recruitment-command.tsx#L33) | Partial | ConfirmationForm |
| [OverviewProfile · overview-profile L98](../../server/views/app/nicejobs/overview-profile.tsx#L98) | Partial | ConfirmationForm |

</details>

<details>
<summary>Table (25)</summary>

| Component and location | Status | Element |
| --- | --- | --- |
| [ActivityChart · dashboard-overview-charts L73](../../client/src/app/app/nicejobs/dashboard-overview-charts.tsx#L73) | Partial | table |
| [DashboardTrends · dashboard-trends L42](../../client/src/app/app/nicejobs/dashboard-trends.tsx#L42) | Partial | table |
| [OpportunityComparison · opportunity-comparison L21](../../client/src/app/app/nicejobs/opportunity-comparison.tsx#L21) | Partial | table |
| [Series · workforce-analytics L30](../../client/src/app/app/nicejobs/workforce-analytics.tsx#L30) | Partial | table |
| [AdminRecordsTable · admin-records-table L49](../../client/src/components/ui/admin-records-table.tsx#L49) | Partial | Table |
| [RecordsTable · records-table L9](../../client/src/components/ui/records-table.tsx#L9) | Partial | Table |
| [DirectoryTable · admin-directory-results L10](../../server/views/app/nicejobs/admin-directory-results.tsx#L10) | Partial | AdminRecordsTable |
| [DirectoryTable · admin-directory-results L11](../../server/views/app/nicejobs/admin-directory-results.tsx#L11) | Partial | RecordsTable |
| [ReportTable · analytics-workspace L39](../../server/views/app/nicejobs/analytics-workspace.tsx#L39) | Partial | table |
| [AnalyticsWorkspace · analytics-workspace L121](../../server/views/app/nicejobs/analytics-workspace.tsx#L121) | Partial | Period comparison |
| [AnalyticsWorkspace · analytics-workspace L141](../../server/views/app/nicejobs/analytics-workspace.tsx#L141) | Partial | ReportTable |
| [DemoEarnings · demo-finance L92](../../server/views/app/nicejobs/demo-finance.tsx#L92) | Partial | table |
| [EnrollmentList · enrollment-list L92](../../server/views/app/nicejobs/enrollment-list.tsx#L92) | Done · Batch 2 UI | AdminRecordsTable |
| [WalletScreen · finance-record-screens L89](../../server/views/app/nicejobs/finance-record-screens.tsx#L89) | Done · Batch 4 UI | Wallet entries |
| [StatementDetail · finance-record-screens L154](../../server/views/app/nicejobs/finance-record-screens.tsx#L154) | Done · Batch 4 UI | Statement entries |
| [FinanceWorkspace · finance-workspace L182](../../server/views/app/nicejobs/finance-workspace.tsx#L182) | Partial | Incentive states |
| [FinanceWorkspace · finance-workspace L186](../../server/views/app/nicejobs/finance-workspace.tsx#L186) | Partial | Outstanding incentive liabilities by wallet |
| [FinanceWorkspace · finance-workspace L192](../../server/views/app/nicejobs/finance-workspace.tsx#L192) | Partial | Wallet balances |
| [FinanceWorkspace · finance-workspace L199](../../server/views/app/nicejobs/finance-workspace.tsx#L199) | Partial | Wallet entries |
| [MonthlyActivityPlansWorkspace · monthly-activity-plans-workspace L44](../../server/views/app/nicejobs/monthly-activity-plans-workspace.tsx#L44) | Done · Batch 3 UI | Active assignments |
| [MonthlyActivityPlansWorkspace · monthly-activity-plans-workspace L111](../../server/views/app/nicejobs/monthly-activity-plans-workspace.tsx#L111) | Done · Batch 3 UI | Monthly activity schedule |
| [IncentiveTerms · overview-progress L140](../../server/views/app/nicejobs/overview-progress.tsx#L140) | Partial | table |
| [ProgrammeManagement · programme-management L35](../../server/views/app/nicejobs/programme-management.tsx#L35) | Partial | table |
| [TrainingContentPanel · training-content L44](../../server/views/app/nicejobs/training-content.tsx#L44) | Partial | table |
| [NiceJobsWorkspace · workspace L157](../../server/views/app/nicejobs/workspace.tsx#L157) | Partial | RecordsTable |

</details>

<details>
<summary>Form (117)</summary>

| Component and location | Status | Element |
| --- | --- | --- |
| [LaunchDemo · scenario-controls L20](../../admin/scenario-controls.tsx#L20) | Partial | Form |
| [ScenarioControls · scenario-controls L30](../../admin/scenario-controls.tsx#L30) | Partial | Form |
| [ScenarioControls · scenario-controls L32](../../admin/scenario-controls.tsx#L32) | Partial | Form |
| [AboutYouForm · about-you-form](../../client/src/app/app/nicejobs/about-you-form.tsx) | Done · registration and onboarding | [Application form checks](application-onboarding-qa.md) |
| [AccountLifecycleForm · account-lifecycle-form L30](../../client/src/app/app/nicejobs/account-lifecycle-form.tsx#L30) | Partial | Form |
| [AdminJobPosting · admin-job-posting L43](../../client/src/app/app/nicejobs/admin-job-posting.tsx#L43) | Partial | Form |
| [LessonEditor · advisor-training-form L43](../../client/src/app/app/nicejobs/advisor-training-form.tsx#L43) | Partial | Form |
| [AdvisorPracticeForm · advisor-training-form L79](../../client/src/app/app/nicejobs/advisor-training-form.tsx#L79) | Partial | Form |
| [AdvisorReviewForm · advisor-training-form L90](../../client/src/app/app/nicejobs/advisor-training-form.tsx#L90) | Partial | Form |
| [CandidateApplicationForm · application-form L104](../../client/src/app/app/nicejobs/application-form.tsx#L104) | Done · Batch 1 UI | Form |
| [CommunicationFilters · communication-filters L18](../../client/src/app/app/nicejobs/communication-filters.tsx#L18) | Partial | Find messages |
| [DashboardHeaderTools · dashboard-header-tools L86](../../client/src/app/app/nicejobs/dashboard-header-tools.tsx#L86) | Partial | Form |
| [DashboardNotificationButton · dashboard-notification-button L21](../../client/src/app/app/nicejobs/dashboard-notification-button.tsx#L21) | Partial | Form |
| [DirectorAccountMenu · director-workspace-menu L124](../../client/src/app/app/nicejobs/director-workspace-menu.tsx#L124) | Partial | Form |
| [DirectoryDelete · directory-delete L32](../../client/src/app/app/nicejobs/directory-delete.tsx#L32) | Partial | Form |
| [EmployeeCommandForm · employee-form L36](../../client/src/app/app/nicejobs/employee-form.tsx#L36) | Partial | Form |
| [FinanceAdjustmentForm · finance-adjustment-form L22](../../client/src/app/app/nicejobs/finance-adjustment-form.tsx#L22) | Partial | Form |
| [FinancePolicyEditor · finance-policy-form L55](../../client/src/app/app/nicejobs/finance-policy-form.tsx#L55) | Partial | Form |
| [GoalProposal · goal-form L19](../../client/src/app/app/nicejobs/goal-form.tsx#L19) | Partial | Form |
| [IntroVideoSettings · intro-video-settings L39](../../client/src/app/app/nicejobs/intro-video-settings.tsx#L39) | Partial | Form |
| [IntroVideoSettings · intro-video-settings L54](../../client/src/app/app/nicejobs/intro-video-settings.tsx#L54) | Partial | Form |
| [AddBusinessArea · job-draft-fields L33](../../client/src/app/app/nicejobs/job-draft-fields.tsx#L33) | Partial | Form |
| [JourneyPublicationForm · journey-publication-form L29](../../client/src/app/app/nicejobs/journey-publication-form.tsx#L29) | Partial | Form |
| [KnowledgeEditor · knowledge-form L95](../../client/src/app/app/nicejobs/knowledge-form.tsx#L95) | Partial | Form |
| [LeadForm · lead-form L41](../../client/src/app/app/nicejobs/lead-form.tsx#L41) | Partial | Form or confirmation form, by command |
| [MonthlyTargetForm · monthly-target-form L32](../../client/src/app/app/nicejobs/monthly-target-form.tsx#L32) | Partial | Onboarding form verified. The monthly plan editor passed the save, reload and keyboard chart checks. The separate profile layout remains open. [Monthly plan checks](participant-planning-qa.md) [Planning checks](earning-plan-qa.md) |
| [ParticipantAccountForm · participant-account-form L31](../../client/src/app/app/nicejobs/participant-account-form.tsx#L31) | Partial | Form |
| [PayoutForm · participant-payout-editor L38](../../client/src/app/app/nicejobs/participant-payout-editor.tsx#L38) | Partial | Payout bank details |
| [Editor · performance-form L62](../../client/src/app/app/nicejobs/performance-form.tsx#L62) | Partial | Form |
| [SnapshotForm · performance-snapshot-form L27](../../client/src/app/app/nicejobs/performance-snapshot-form.tsx#L27) | Partial | Form |
| [PreOfferForm · pre-offer-form L29](../../client/src/app/app/nicejobs/pre-offer-form.tsx#L29) | Partial | Form |
| [VacancyEditor · product-registry L53](../../client/src/app/app/nicejobs/product-registry.tsx#L53) | Partial | Form |
| [RecipientGroupForm · recipient-group-registry L91](../../client/src/app/app/nicejobs/recipient-group-registry.tsx#L91) | Partial | Form |
| [RegistrationAction · registration-action L14](../../client/src/app/app/nicejobs/registration-action.tsx#L14) | Partial | [Participant acceptance tested](application-onboarding-qa.md). Staff actions remain in the admin checklist. |
| [RegistryForm · registry-card L42](../../client/src/app/app/nicejobs/registry-card.tsx#L42) | Partial | Form |
| [StaffAccessForm · staff-access-form L23](../../client/src/app/app/nicejobs/staff-access-form.tsx#L23) | Partial | Form |
| [TrainingConfiguration · training-configuration L51](../../client/src/app/app/nicejobs/training-configuration.tsx#L51) | Partial | Form |
| [TrainingSessionCancel · training-session-form L37](../../client/src/app/app/nicejobs/training-session-form.tsx#L37) | Partial | Form |
| [TrainingSessionForm · training-session-form L53](../../client/src/app/app/nicejobs/training-session-form.tsx#L53) | Partial | Form |
| [TrendDateControl · trend-date-control L55](../../client/src/app/app/nicejobs/trend-date-control.tsx#L55) | Partial | Trend date range |
| [VisionForm · vision-form L15](../../client/src/app/app/nicejobs/vision-form.tsx#L15) | Done | A signed-in participant saved a personal goal and recovered it after reload. [Planning QA](participant-planning-qa.md) |
| [AutomationDraftForm · workforce-control-form L34](../../client/src/app/app/nicejobs/workforce-control-form.tsx#L34) | Partial | Form |
| [WorkforceCommandForm · workforce-control-form L42](../../client/src/app/app/nicejobs/workforce-control-form.tsx#L42) | Partial | Form |
| [AutomationScheduleForm · workforce-control-form L48](../../client/src/app/app/nicejobs/workforce-control-form.tsx#L48) | Partial | Form |
| [JobsActivatePinForm · activate-pin-form L18](../../client/src/app/sites/%5Bsite%5D/activate-pin-form.tsx#L18) | Done | [Recovery and activation form checks](account-recovery-qa.md) |
| [JobsDirectorActivationForm](../../client/src/app/sites/%5Bsite%5D/activate/jobs-director-form.tsx) | Done | Email verification, email-only activation, mobile activation and resend. [Account access QA](account-access-qa.md) |
| [PbaIntakeForm · pba-form L50](../../client/src/app/sites/%5Bsite%5D/aira/apply/pba-form.tsx#L50) | Done | Form |
| [JobsEmailAuthForm · email-auth-form L31](../../client/src/app/sites/%5Bsite%5D/email-auth-form.tsx#L31) | Done | [Recovery and activation form checks](account-recovery-qa.md) |
| [JobsPhoneAuthForm · phone-auth-form L38](../../client/src/app/sites/%5Bsite%5D/phone-auth-form.tsx#L38) | Done | [PIN reset checked](account-recovery-qa.md). [Participant and admin sign-in checks](account-access-qa.md). |
| [ApplicantPhoneSignupForm · phone-form L37](../../client/src/app/sites/%5Bsite%5D/signup/phone-form.tsx#L37) | Done | [Registration form checks](registration-account-qa.md) |
| [ApplicantPhoneSignupForm · phone-form L60](../../client/src/app/sites/%5Bsite%5D/signup/phone-form.tsx#L60) | Done | [Registration form checks](registration-account-qa.md) |
| [SignInAfterSignup · setup-pin-form L25](../../client/src/app/sites/%5Bsite%5D/signup/setup-pin/setup-pin-form.tsx#L25) | Done | [Registration form checks](registration-account-qa.md) |
| [SetupPinForm · setup-pin-form L53](../../client/src/app/sites/%5Bsite%5D/signup/setup-pin/setup-pin-form.tsx#L53) | Done | [Registration form checks](registration-account-qa.md) |
| [JobsVerificationForm · verify-email-form L85](../../client/src/app/sites/%5Bsite%5D/verify-email-form.tsx#L85) | Done | [Registration form checks](registration-account-qa.md) |
| [JobsVerificationForm · verify-email-form L97](../../client/src/app/sites/%5Bsite%5D/verify-email-form.tsx#L97) | Done | [Registration form checks](registration-account-qa.md) |
| [Introduction](../../client/src/app/sites/jobs-ui/start-now.tsx) | Done | The skip and continue actions opened signup from the expected player states. [Introduction QA](registration-introduction-qa.md) |
| [ConfirmationForm · confirmation-form L42](../../client/src/components/ui/confirmation-form.tsx#L42) | Partial | Form |
| [Form · form L11](../../client/src/components/ui/form.tsx#L11) | Partial | HeroForm |
| [HistoryFilters · admin-history-filters L26](../../server/views/app/nicejobs/admin-history-filters.tsx#L26) | Done | Filter history |
| [AdminRecordSearch · admin-record-search L22](../../server/views/app/nicejobs/admin-record-search.tsx#L22) | Partial | Form |
| [AdminResourceLibrary · admin-resource-library L136](../../server/views/app/nicejobs/admin-resource-library.tsx#L136) | Partial | Form |
| [QueueFilters · admission-queue L65](../../server/views/app/nicejobs/admission-queue.tsx#L65) | Partial | Filter admissions |
| [AnalyticsWorkspace · analytics-workspace L98](../../server/views/app/nicejobs/analytics-workspace.tsx#L98) | Partial | Report filters |
| [ApplicantLists · applicant-applications L96](../../server/views/app/nicejobs/applicant-applications.tsx#L96) | Done · Batch 1 UI | Form |
| [ApplicationWorkspace · application-workspace L145](../../server/views/app/nicejobs/application-workspace.tsx#L145) | Partial | Form |
| [Save · demo-admissions L34](../../server/views/app/nicejobs/demo-admissions.tsx#L34) | Partial | Form |
| [DemoAdmissions · demo-admissions L76](../../server/views/app/nicejobs/demo-admissions.tsx#L76) | Partial | Form |
| [Command · demo-finance L27](../../server/views/app/nicejobs/demo-finance.tsx#L27) | Partial | Form |
| [TaskForm · demo-mission-detail L53](../../server/views/app/nicejobs/demo-mission-detail.tsx#L53) | Partial | Form |
| [StartTask · demo-mission-detail L76](../../server/views/app/nicejobs/demo-mission-detail.tsx#L76) | Partial | Form |
| [DemoShareResources · demo-opportunity-hub L54](../../server/views/app/nicejobs/demo-opportunity-hub.tsx#L54) | Done | Form |
| [Command · demo-participant-activity L34](../../server/views/app/nicejobs/demo-participant-activity.tsx#L34) | Partial | Form |
| [EmployeeWorkspace · employee-workspace L56](../../server/views/app/nicejobs/employee-workspace.tsx#L56) | Partial | Form |
| [EmployeeWorkspace · employee-workspace L61](../../server/views/app/nicejobs/employee-workspace.tsx#L61) | Partial | Form |
| [EnrollmentTeamControls · enrollment-detail L68](../../server/views/app/nicejobs/enrollment-detail.tsx#L68) | Partial | Form |
| [OpportunitySearch](../../server/views/app/nicejobs/opportunity-browse.tsx#L31) | Done | Job title, area, submit and reset · [checks](participant-opportunities-qa.md) |
| [WalletScreen · finance-record-screens L82](../../server/views/app/nicejobs/finance-record-screens.tsx#L82) | Done · Batch 4 UI | Form |
| [StatementDetail · finance-record-screens L151](../../server/views/app/nicejobs/finance-record-screens.tsx#L151) | Done · Batch 4 UI | Form |
| [FinanceWorkspace · finance-workspace L145](../../server/views/app/nicejobs/finance-workspace.tsx#L145) | Partial | Form |
| [FinanceWorkspace · finance-workspace L196](../../server/views/app/nicejobs/finance-workspace.tsx#L196) | Partial | Form |
| [JobTemplateLibrary · job-template-library L74](../../server/views/app/nicejobs/job-template-library.tsx#L74) | Partial | Search job templates |
| [KnowledgeWorkspace · knowledge-workspace L53](../../server/views/app/nicejobs/knowledge-workspace.tsx#L53) | Partial | Form |
| [LeadDetail · lead-detail L110](../../server/views/app/nicejobs/lead-detail.tsx#L110) | Done · Batch 5 UI | Find eligible worker |
| [AssignedFilters · lead-records L60](../../server/views/app/nicejobs/lead-records.tsx#L60) | Done · Batch 5 UI | Find leads |
| [FollowupQueue · lead-records L124](../../server/views/app/nicejobs/lead-records.tsx#L124) | Done · Batch 5 UI | Filter follow-ups |
| [LeadWorkspace · lead-workspace L86](../../server/views/app/nicejobs/lead-workspace.tsx#L86) | Partial | Lead pool filters |
| [MonthlyActivityPlansWorkspace · monthly-activity-plans-workspace L41](../../server/views/app/nicejobs/monthly-activity-plans-workspace.tsx#L41) | Done · Batch 3 UI | Form |
| [MonthlyActivityPlansWorkspace · monthly-activity-plans-workspace L79](../../server/views/app/nicejobs/monthly-activity-plans-workspace.tsx#L79) | Done · Batch 3 UI | Form |
| [MonthlyActivityPlansWorkspace · monthly-activity-plans-workspace L88](../../server/views/app/nicejobs/monthly-activity-plans-workspace.tsx#L88) | Done · Batch 3 UI | Form |
| [MonthlyActivityPlansWorkspace · monthly-activity-plans-workspace L106](../../server/views/app/nicejobs/monthly-activity-plans-workspace.tsx#L106) | Done · Batch 3 UI | Form |
| [OnboardingWorkspace · onboarding-workspace L55](../../server/views/app/nicejobs/onboarding-workspace.tsx#L55) | Partial | Filter enrollments |
| [AdmissionTracker · overview-progress L79](../../server/views/app/nicejobs/overview-progress.tsx#L79) | Partial | Form |
| [ParticipantManagementWorkspace · participant-management-workspace L58](../../server/views/app/nicejobs/participant-management-workspace.tsx#L58) | Partial | Form |
| [PerformanceWorkspace · performance-workspace L66](../../server/views/app/nicejobs/performance-workspace.tsx#L66) | Partial | Form |
| [RecruitmentWorkspace · recruitment-workspace L23](../../server/views/app/nicejobs/recruitment-workspace.tsx#L23) | Partial | Form |
| [RegistrationReview · registration-review L133](../../server/views/app/nicejobs/registration-review.tsx#L133) | Partial | Form |
| [ShareResources · share-resources L42](../../server/views/app/nicejobs/share-resources.tsx#L42) | Done | Form |
| [WorkerActivity · worker-activity L140](../../server/views/app/nicejobs/worker-activity.tsx#L140) | Done · Batch 3 UI | Form |
| [WorkforceControlWorkspace · workforce-control-workspace L39](../../server/views/app/nicejobs/workforce-control-workspace.tsx#L39) | Partial | Form |
| [WorkforceControlWorkspace · workforce-control-workspace L45](../../server/views/app/nicejobs/workforce-control-workspace.tsx#L45) | Partial | Form |
| [WorkforceControlWorkspace · workforce-control-workspace L59](../../server/views/app/nicejobs/workforce-control-workspace.tsx#L59) | Partial | Form |
| [WorkforceControlWorkspace · workforce-control-workspace L64](../../server/views/app/nicejobs/workforce-control-workspace.tsx#L64) | Partial | Form |
| [NiceJobsWorkspace · workspace L107](../../server/views/app/nicejobs/workspace.tsx#L107) | Partial | Form |
| [NiceJobsWorkspace · workspace L150](../../server/views/app/nicejobs/workspace.tsx#L150) | Partial | Form |
| [NiceJobsWorkspace · workspace L164](../../server/views/app/nicejobs/workspace.tsx#L164) | Partial | Form |
| [Gateway · page L81](../../server/views/sites/%5Bsite%5D/gateway/page.tsx#L81) | Partial | Form |
| [Gateway · page L82](../../server/views/sites/%5Bsite%5D/gateway/page.tsx#L82) | Partial | Form |
| [Gateway · page L91](../../server/views/sites/%5Bsite%5D/gateway/page.tsx#L91) | Partial | Form |
| [Gateway · page L93](../../server/views/sites/%5Bsite%5D/gateway/page.tsx#L93) | Partial | Form |
| [Gateway · page L94](../../server/views/sites/%5Bsite%5D/gateway/page.tsx#L94) | Partial | Form |
| [Gateway · page L103](../../server/views/sites/%5Bsite%5D/gateway/page.tsx#L103) | Partial | Form |
| [OpportunityEcosystem · page L36](../../server/views/sites/%5Bsite%5D/signup/next/page.tsx#L36) | Done | Opportunity introduction · [checks](earning-plan-qa.md) |
| [InitialEarningPlanPage · page L42](../../server/views/sites/%5Bsite%5D/signup/target-complete/page.tsx#L42) | Done | Accepted-opportunity plan · [checks](earning-plan-qa.md) |
| [InitialEarningPlanPage · page L58](../../server/views/sites/%5Bsite%5D/signup/target-complete/page.tsx#L58) | Done | Personal plan · [checks](earning-plan-qa.md) |

</details>

## Phase approvals

| Phase | Status |
| --- | --- |
| 1 · Audit and coverage checklist | Done |
| 2 · Admin shared controls and Mentor retirement | Done |
| 2 · Shared control adoption outside admin | Partial |
| 3 · Authentication and common pages | Partial · [Recovery](account-recovery-qa.md), [participant account setup](registration-account-qa.md) and [post-signup registration](application-onboarding-qa.md) passed with disposable accounts. See the [account access QA report](account-access-qa.md) for sign-in and director SMS coverage. Manual assistive-technology checks remain. [Public, staff and native mail QA](workspace-completion-qa.md) |
| 4 · Job seeker and training | Done for the [listed redesign batches and route checks](workspace-completion-qa.md). Additional form states are tracked in the source index. |
| 5 · Workforce and earnings | Done for the [listed redesign batches and route checks](workspace-completion-qa.md). Additional form states are tracked in the source index. |
| 6 · Admin workflows | Done for the [listed redesign batches and route checks](workspace-completion-qa.md). Additional form states are tracked in the source index. |
| 7 · Responsive, accessibility and consistency QA | Partial |

The original eight redesign batches and the follow-on workspace batches have been implemented. The remaining Partial entries identify specific state, device, and assistive-technology verification work. [Latest checks and changed files](workspace-completion-qa.md). [Batch 8 results](batch-8-report.md) · [Batch 7 results](batch-7-report.md) · [Batch 6 results](batch-6-report.md) · [Batch 5 results](batch-5-report.md) · [Proposed batches](redesign-audit.md) · [Earlier component test report](component-test-report.md)
