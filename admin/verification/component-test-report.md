# NICEJOBS component test report

**10 December 2026 · Local development · Chrome and PostgreSQL**

The review covered all 44 destinations in staff navigation, the 13 main participant screens in the supplied overview and five additional participant screens. Every listed screen opened with its expected workspace. The browser also followed level, mission and small-job detail links. At 390 px, 1,100 px and 1,366 px, all 62 listed screens fit the page width and displayed a workspace heading.

## Results at a glance

| Check | Result |
| --- | --- |
| Automated suite | 388 passed in 79 test files, including the new tracker regression. |
| Type checking and lint | The project-wide checks passed during the review. After the final search-control changes, server type checking and lint on all six edited source and test files passed again. |
| PostgreSQL integration | All six runs passed using disposable local databases. |
| Staff browser | 44 workspaces opened. Thirteen focused checks passed across the admin shell, input validation, media controls, sorting, mobile filters, training tabs, exports and search resets. |
| Participant browser | 18 screens opened. All 11 targeted workflows passed after retesting, including evidence submission, review and saved state after reload. |
| Internal links | 159 distinct admin URLs and 121 participant URLs returned their workspace. All 41 admin and 13 participant in-page targets checked were present. |
| Responsive layouts | All 124 phone and wide desktop checks passed. Each of the 62 screens showed its heading and fit the viewport at 390 px and 1,366 px. |

## Admin sign-in

The designated local administrator signed in through the mobile-number and PIN form after the requested PIN reset. A fresh browser session reached the protected Operations overview. The updated PIN was also accepted after restarting the app. Credentials and account records are omitted from this report.

The PIN mismatch alert uses the existing NICEJOBS error colours. Its text-to-background contrast is 7.28:1 in the light theme and 8.11:1 in the dark theme, calculated from the foreground and background values used by the alert.

## Small real jobs as training

| Test | Observed result |
| --- | --- |
| Assign a practical job to a participant | The PostgreSQL test created a participant assignment and a practical job. The participant could open their assigned work. |
| Open a level and do the work | In Chrome, the participant opened the job from the level, started it, entered evidence and saved a draft. The same evidence was present after refreshing. |
| Complete the job | Submitting the saved activity displayed its completed status and evidence. The database tests verified required evidence and updated level progress. |
| Distinguish training from other work | The database fixture included ordinary work alongside the practical job. Only the practical job counted toward the level’s training total. |
| Protect scope and repeated actions | Database tests checked assignment ownership, concurrent retries and revocation. Training review tests also covered revisions, reviewer feedback and completion. |

The browser submission used the active AIRA level. Levels 4 and 5 are configured as future previews in the supplied journey. Their destinations and preview states were checked by the navigation suite.

## Admission tracker correction

A browser test reproduced a loss of search context. Searching for a learner, opening the enquiry and choosing **Back to Admission Tracker** returned the participant to the full list. The fix carries the search, opportunity, stage and record filter through the demo detail page and its save actions. The operational tracker now also carries its selected tab and pagination through lead and verification detail links.

The same search, open and return sequence passed in Chrome after the change. A permanent regression test also checks the detail link, edit return address and back link with all four demo filters selected. Operational database tests separately checked ownership, search and pagination.

## Search controls

Onboarding, My Reviews, Improvement Plans and Workforce Performance accepted a search but had no one-click way to remove it. Each now has a **Clear search** link when a term is active. A Chrome retest on all four screens confirmed the field emptied and the queue or date filter remained selected.

## Participant screens

Each row describes a browser action or an observed result. The participant browser used isolated fictional data. Operational business rules were tested separately against PostgreSQL.

| Screen | What was exercised |
| --- | --- |
| Today | Opened the journey shortcut. After a profile edit, Today greeted the participant by the updated first name. |
| My Journey | Continued an active level and opened an assigned practical job. The navigation test also checked all five level destinations. |
| My Missions | Opened the Today filter. The navigation suite checked all 13 AIRA missions and the task links within them. |
| My Earnings | Selected Credits, expanded a credit and opened its source admission. |
| Account overview | Edited the participant name, confirmed the saved profile and reopened Today. |
| My Training | Opened the orientation and earning-model module. The training database fixture also checked submitted work and feedback. |
| AI Mentor | Sent a question, received the demo reply and reloaded the saved conversation. |
| My earning plan | Changed the target, saved it and confirmed the new amount after reload. |
| 30-Day Progress | Selected a different date and opened its daily activity. |
| Opportunities | Followed the requirements link for an opportunity. |
| Opportunity Details | Selected the AIRA opportunity and opened its detail view. |
| Admission Tracker | Created a consented enquiry, edited its follow-up, recorded an application and submitted it for independent review. Searched, opened the record and returned to the same results. |
| Share & Resources | Submitted a resource search, opened a matching preview and confirmed its sharing controls appeared, then cleared the filter. |
| Notifications | Marked a notification read, restored its unread status and followed a tracker link. |
| Support & Help | Created a fictional request and confirmed it remained in support history after reload. |
| Opportunity Agreement | Opened the agreement screen and followed its opportunity link. |
| Monthly Review | Opened the review and used its All filter. The PostgreSQL suite separately checked month closure and rollover. |
| AI Practice Room | Opened a practice scenario from the room. |

## Admin workspaces

Chrome opened every row below using the local administrator’s normal session. Where a search is listed, the test submitted it and verified that the route reflected the term. “Cleared search” means the reset removed the term. Link navigation, form validation and data-changing workflows are identified separately.

| Workspace | Browser action or observation |
| --- | --- |
| Operations overview | Refreshed the dashboard and opened and closed its nine disclosure panels. |
| Search records | Submitted and cleared a search. |
| Your notifications | Opened the All filter. |
| Staff appointments and access | Submitted and cleared a search. |
| Organization directory | Opened company profiles. |
| Products & Programmes | Followed the companies and brands link. |
| Mentor practice scenarios | Opened a practice scenario category. |
| Participant communications | Submitted and cleared a search. |
| Content library | Submitted and cleared a search. |
| Launch job setup | Opened job postings and toggled a disclosure. |
| Journey and mission management | Opened the participant-selection link for a practical job and toggled a disclosure. |
| Job posting templates | Submitted and cleared a search. |
| Job posting drafts | Submitted and cleared a search. |
| Published job postings | Submitted and cleared a search. |
| Finance policies | Submitted and cleared a search. |
| Incentives | Submitted and cleared a search. |
| Wallets | Submitted and cleared a search. |
| Settlements | Submitted and cleared a search. |
| Statements | Submitted and cleared a search. |
| Adjustments | Submitted and cleared a search. |
| Payouts | Submitted and cleared a search. |
| Onboarding Management | Submitted and cleared a search. Changed the applicant table’s sort direction twice. |
| Registered participants | Submitted and cleared a search. |
| Participant support | Opened the case queue. |
| People and goals | Submitted and cleared a search. |
| Monthly activity plans | Submitted and cleared a search. |
| Onboarding | Submitted and cleared a search while keeping the other selected filter. |
| Training | Opened lessons, reviews, content and sessions and verified that each tab displayed its own panel. |
| My Reviews | Submitted and cleared a search while keeping the other selected filter. |
| Ready for Activation | Opened the workforce link. |
| Lead Pool | Submitted and cleared a search. At 390 px, opened collapsed filters, searched for a missing lead, saw the empty state and cleared it. |
| Improvement Plans | Submitted and cleared a search while keeping the other selected filter. |
| Applications | Submitted and cleared a search. |
| Admission verification | Submitted and cleared a search. |
| Finance exceptions | Submitted and cleared a search. |
| Analytics and reports | Opened a report disclosure and downloaded a CSV. Verified its header and at least one data row. |
| Audit history | Submitted and cleared a search. |
| Workforce Command Center | Opened the command-center link. |
| Workforce Performance | Submitted and cleared a search while keeping the other selected filter. |
| Workforce exceptions | Followed the link back to the command center. |
| System and launch readiness | Opened introduction media settings. |
| Introduction Media Management | Confirmed blank and malformed language codes fail validation. Switched between video and audio, checked the accepted file formats and verified that an incomplete draft could not be saved. |
| Automation workflows | Opened the workspace and its command-center link. |
| Execution monitoring | Opened the workspace and its command-center link. |

Across the admin shell, the light/dark setting survived a reload. The workspace finder returned matching destinations and closed with Escape. The help and account menus opened and closed. The admin content areas exposed 353 links, 158 buttons or disclosure controls and 40 forms at the test viewport. These counts describe the controls observed. The rows above identify which interactions were exercised.

## Database and service checks

Six integration runs used disposable local PostgreSQL databases. The tests covered the following workflows in addition to practical jobs.

| Area | Verified outcomes |
| --- | --- |
| Registration and sign-in | Registration, single-use email links and codes, PIN sign-in, session and logout, rate limiting, scoped staff activation and rollback. Admin and participant sessions worked independently in one cookie jar. |
| Staff and organization | Scoped company and division edits, duplicate handling, protected records, audit history, delegated roles, suspension, reactivation and session revocation. |
| Job publication, onboarding and training | Custom job publication and visibility, candidate application, concurrent offer acceptance, lesson submissions, revisions and feedback. |
| Enquiries and admissions | Scoped search and pagination, partner attribution, payment evidence, independent verification, eligibility, refunds and reporting dates. |
| Earnings and payouts | Wallet balances by currency and partner, credits and reversals, independent settlement approval, repeat payout requests, receipts and reconciliation. Bank summaries were masked. |
| Monthly work | Dated task generation, concurrent schedules, stale templates, independent month-end closure and rollover. |
| Content and communication | Private media and document uploads, byte-range reads, notifications, unread status, audience scope and recipient-group changes. |
| Reports and support | Report permissions, period comparisons, mentor guidance, support reassignment, stale edits, escalation and resolution. |

## Coverage limits

- Staff browser checks used existing local records for navigation, search, controls and exports. Publishing, staff-role changes, approvals and financial writes used test fixtures.
- The mentor browser check used the demo reply. External AI inference, real mailbox or SMS delivery, a live CRM callback, production object storage and bank transfers require separate provider tests.
- Layout testing used Chrome with emulated viewport sizes. The lead-filter interaction also ran at phone width. Physical-device voice capture, screen-reader use and cross-browser accessibility remain unverified.
- Direct reproduction commands from the project root include `npm --prefix server run typecheck`, `npm --prefix server run lint`, `npm --prefix server test` and `npm --prefix server run test:postgres`. The integration runner also accepts `--advisor-training`, `--public-job-template`, `--directory-divisions`, `--admin-notifications` and `--recipient-groups`.
