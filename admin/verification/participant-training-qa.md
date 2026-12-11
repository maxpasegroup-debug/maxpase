# Level Details, Mission Details and My Training

11 December 2026

| Screen | Change | Verified behavior |
| --- | --- | --- |
| Level Details | The header groups the level name, status and available next action. Participants can jump straight to their assigned small jobs. Completed levels put onward navigation above the list. | A worker opened the correct assignment from My Training, finished its small job and returned to the same level. Progress updated to 1 of 1. The demo’s Completed filter retained the level and filtered its missions. |
| Mission Details | The activity name is the page heading. The task, resources and completion controls are grouped together. Recorded read failures offer a retry, and optional practice shows how many checklist steps are checked. | Chrome started a worker’s small job, submitted evidence and confirmed completion. An enrolled participant started a lesson, resumed it from My Training, acknowledged completion and found it in learning history. Optional practice persisted to My Missions. Regression tests distinguish read failures from denied access and check the paginated return link. |
| My Training | A recommended lesson or an unfinished practical assignment appears first. A worker without an active lesson sees their pending training jobs. Self-guided guides have a separate section with module counts and reading times. | Chrome opened the assigned job, started and resumed a lesson, followed the guide shortcut, expanded a module by keyboard, and returned to the library. A restricted guide showed an unavailable state. [Mobile My Training screenshot](participant-training-360.png) |

## Browser checks

| Test account | States checked | Width and appearance combinations passed |
| --- | --- | ---: |
| Participant | Orientation level, future level, optional practice, unavailable mission, training library, guide, unavailable guide | 56 |
| Worker with an assigned job | My Training, assigned level, small job details | 24 |
| Participant enrolled in a lesson | My Training with a recommended lesson, lesson details | 16 |
| Built-in demo | Assigned level, training library, mission, individual task, locked level, locked mission | 48 |
| **Total** | **18 distinct screen states** | **144** |

Chrome checked each state at 360, 768, 1024 and 1440 px in light and dark mode with reduced motion. Checks covered horizontal overflow, visible action and form targets, form labels, and sampled text contrast of at least 4.5:1. The worker and enrollment flows used disposable accounts and an isolated PostgreSQL database. Manual screen-reader and physical-device checks remain open.

The production build passed compilation, TypeScript checks and page generation. ESLint passed on the changed TypeScript and TSX files. The full regression suite passed all 509 tests across 91 files.

## Changed files

| Area | Files in this batch |
| --- | --- |
| Level Details | [Participant levels](../../server/views/app/nicejobs/participant-levels.tsx), [shared level summary](../../server/views/app/nicejobs/level-summary.tsx) |
| Mission Details | [Mission routing and read states](../../server/views/app/nicejobs/overview-journey.tsx), [mission layout](../../server/views/app/nicejobs/mission-activity.tsx), [practice checklist](../../client/src/app/app/nicejobs/overview-journey-missions.tsx) |
| My Training | [Training library](../../server/views/app/nicejobs/overview-opportunity-training.tsx), [loading state](../../server/views/app/nicejobs/participant-dashboard.tsx) |
| Demo variants | [Level and training views](../../server/views/app/nicejobs/demo-journey.tsx), [mission and task detail](../../server/views/app/nicejobs/demo-mission-detail.tsx) |
| Styles | [Training screen styles](../../client/src/app/app/nicejobs/training-detail.module.css), [practice media sizing](../../client/src/app/app/nicejobs/overview-journey.module.css) |
| Verification | [Training regression tests](../../server/tests/participant-training-screens.test.ts), [coverage checklist](theme-coverage.md), this report and the mobile screenshot |
