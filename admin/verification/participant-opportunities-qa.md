# Opportunities, Opportunity Details and Opportunity Agreement

11 December 2026 · Participant workspace

| Screen | Participant experience | Verified behavior |
| --- | --- | --- |
| Opportunities | Cards group the role, employer, eligibility, application, training progress and incentives. A participant can filter by title and area, open a role and return to the same results. | Chrome searched by title, selected an area, recovered from an empty search and retained both filters on return. The demo catalogue also supports search and reset. Regression tests checked first-page and next-page links and retrying a failed search with its original cursor. |
| Opportunity Details | The role name is the main heading. The available next action appears before eligibility, incentives and the full published terms. | A new applicant opened the application entry point. A participant with an issued offer opened its agreement. The full terms opened by keyboard. An unavailable role supplied a route back to the list. |
| Opportunity Agreement | The header shows the role, offer status, version and recorded dates. Participants can read the issued terms, download the full agreement and review their application history. | Chrome downloaded a valid PDF, verified the required consent, cancelled and reopened the confirmation, then accepted the offer. The accepted status persisted after reloading. A historical offer without a title displayed the application’s role name. Its expiry removed the acceptance action. |

[Desktop Opportunities screenshot](participant-opportunities-1440.png) · [Mobile agreement screenshot](participant-agreement-360.png)

## Browser and accessibility checks

| Data and environment | States tested | Width and appearance combinations passed |
| --- | --- | ---: |
| Signed-in participants, isolated PostgreSQL | Catalogue, filtered and empty results, role with an offer, role open for application, unavailable role, issued, accepted, expired, inaccessible and empty agreements | 88 |
| Built-in participant demo | Catalogue, filtered and empty results, role details, assignment agreement | 40 |
| **Total** | **16 states at four widths in two appearances** | **128** |

Chrome tested 360, 768, 1024 and 1440 px in the existing light and dark themes with reduced motion enabled. The checks covered horizontal overflow, accessible names for visible form fields, 44 px action targets and sampled text contrast of at least 4.5 to 1. Keyboard checks included navigating the filters, expanding terms, focusing the consent checkbox and dismissing confirmation. A separate page-load check verified both saved appearance preferences.

The signed-in flow used disposable local accounts, a published test role and an independently reviewed test offer. Verification covered the PDF response, persisted acceptance and the visible training-job link. Manual screen-reader and physical-device testing remain open.

## Build and tests

The Next.js production build passed compilation, TypeScript checking and page generation. All 514 tests across 92 files passed, including five new regression tests. The server TypeScript check passed, including the regression test file. ESLint passed on the changed TypeScript and TSX files. The regression tests simulate service failures and access denials and check that inactive, accepted and expired offers omit the acceptance action.

## Changed files

| Area | Files |
| --- | --- |
| Opportunity catalogue | [Shared search and role cards](../../server/views/app/nicejobs/opportunity-browse.tsx), [participant catalogue](../../server/views/app/nicejobs/explore-opportunities.tsx), [catalogue styles](../../client/src/app/app/nicejobs/explore-opportunities.module.css) |
| Role details and agreement | [Participant screens](../../server/views/app/nicejobs/overview-opportunity.tsx), [screen styles](../../client/src/app/app/nicejobs/overview-opportunity.module.css), [loading states](../../server/views/app/nicejobs/participant-dashboard.tsx) |
| Built-in demo | [Demo catalogue](../../server/views/app/nicejobs/demo-opportunity-hub.tsx), [role and agreement screens](../../server/views/app/nicejobs/demo-journey.tsx) |
| Verification | [Regression tests](../../server/tests/participant-opportunity-screens.test.ts), [coverage checklist](theme-coverage.md), this report and the two screenshots above |
