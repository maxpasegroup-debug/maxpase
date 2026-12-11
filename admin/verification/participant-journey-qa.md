# Today, My Journey and My Missions

11 December 2026

| Screen | What changed | How it was checked |
| --- | --- | --- |
| Today | The next mission has a named heading and action. Earnings show the monthly goal, verified earnings and remaining amount. A missing earnings total leaves the progress bar hidden. | Chrome opened My Journey by keyboard, reloaded the page using the mission retry action, and opened Today through its `overview` alias. Rendering tests distinguish a verified zero from unavailable earnings. |
| My Journey | The current level, status and next action sit together above the map. Active assignments link to their small training jobs. The level list is available before hydration and is the default with reduced motion. | Chrome opened a level from the list and switched map modes. Automated tests cover the active assignment link, a completed level, and progression past locked or future levels. |
| My Missions | Cards label each mission’s status and distinguish scheduled, due and completion dates. Filter counts reflect active filters. A failed read offers a retry and withholds progress totals when no records loaded. | Chrome opened the filters, selected Completed, reset a status filter, opened a practice checklist and completed it. The completed row showed the saved date. An invalid date in browser storage was ignored. Rendering tests cover assigned cards, empty filters and failed reads. |

## Responsive and accessibility checks

Chrome tested the three participant pages and the expanded mission filters at 360, 768, 1024 and 1440 px in light and dark mode with reduced motion. All 32 combinations passed checks for horizontal overflow, 44 px visible action targets and sampled text contrast. The browser used an isolated local PostgreSQL database and a participant account. The practice checklist saved only to that test browser. [Mobile My Missions screenshot](participant-missions-360.png)

The built-in demo supplied populated missions and earnings for another 24 combinations at the same sizes and appearances. All 24 passed. Chrome also opened My Journey from the demo mission list. With motion enabled and WebGL disabled, the map displayed its fallback message and linked level list.

The production build passed compilation, TypeScript checks and page generation. ESLint passed on the changed TypeScript and TSX files. All 506 regression tests across 90 files passed. Manual screen-reader and physical-device checks remain open.

## Changed files

| Area | Files |
| --- | --- |
| Today and missions | [Overview and mission data presentation](../../server/views/app/nicejobs/overview-journey.tsx), [mission list](../../client/src/app/app/nicejobs/overview-journey-missions.tsx), [workspace styles](../../client/src/app/app/nicejobs/overview-journey.module.css) |
| Journey | [Current-level heading](../../server/views/app/nicejobs/journey-heading.tsx), [participant levels](../../server/views/app/nicejobs/participant-levels.tsx), [demo journey](../../server/views/app/nicejobs/demo-journey.tsx), [map and list](../../client/src/app/app/nicejobs/journey-map-view.tsx), [map styles](../../client/src/app/app/nicejobs/journey-map-view.module.css) |
| Loading | [Participant dashboard](../../server/views/app/nicejobs/participant-dashboard.tsx) |
| Regression tests | [Participant screen states](../../client/tests/participant-journey-screens.test.ts), [level navigation](../../server/tests/participant-level-navigation.test.ts) |
| Verification | [Coverage checklist](theme-coverage.md), this report and the mobile screenshot |

The next proposed batch covers Level Details, Mission Details and My Training.
