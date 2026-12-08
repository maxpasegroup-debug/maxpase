# NICEJOBS local participant demo

The [participant implementation report](participant-implementation.md) documents the live and demo routes, action inventory, data model, acceptance checks and browser captures.

Rahul K starts as an Academic Advisor for AIRA Startup Skool. He has finished orientation and required AIRA training. One verified admission has earned ₹8,000 toward his ₹50,000 monthly target. A second fictional application is waiting for review.

## Run from the project root

Use Node.js 24 and the existing NICEJOBS dependencies in `server/node_modules`. With those dependencies installed, the demo works offline.

```sh
npm --prefix admin run seed:demo
npm --prefix admin run dev
```

Open [Rahul’s local demo](http://127.0.0.1:3100/sites/jobs/gateway?demo=rahul), choose a preset, then select **Open participant demo**. The launcher runs the existing client on loopback port 3100 with a process-local signing secret and a disconnected database URL. Set `PORT` on the launch command to choose a different port. This demo runs independently of the API server and PostgreSQL.

**Local demo · Scenario controls** appears above each demo view. **Load scenario** replaces the current browser session’s fictional records with a fresh preset. **Monthly Review → Start next month** advances the same participant and preserves history. Refreshing keeps the current session. **Exit demo** clears the browser’s demo cookie.

## A five-minute walkthrough

1. Open the default preset and choose the Level 2 flag in **My Journey**. Open a mission, then one of its tasks. The prerequisites, instructions, resources and evidence requirements appear beside the activity.
2. In **My Admissions**, find the pending AIRA application. Use the local reviewer command below to verify it. **My Earnings** now shows two verified admissions and ₹16,000. Submit another AIRA admission and verify it. The total becomes ₹24,000, Level 2 completes, and Level 3 opens. Optional activities can still be completed later.
3. Open Nidus from its flag, complete the required readiness activities and accept the Defence Career Mentor assignment. AIRA remains available. The **Both opportunities active** preset takes you directly to this point.
4. From that preset, use the local reviewer command to verify the pending Nidus admission. Three AIRA admissions and one Nidus admission earn a combined ₹36,000 for the month. Submit and verify one more approved admission to reach ₹50,000. Pending estimates appear separately until verification.
5. Use **Monthly Review → Start next month**. The new month starts at zero with the same target. Use the month picker to review the previous month. The same rollover also works at ₹36,000 with the previous target missed.

## Review a fictional admission

### PBA student application demo

An assigned Academic Advisor can open **Share & Resources → Open the student form** to get their referral link, or **Admission Tracker → Enter a student application manually** to record a student who agreed to a call. Both routes appear under the same advisor’s recent PBA applications. Use fictional contact details. The default Rahul preset includes this assignment.

The [sample student form](http://localhost:3000/sites/jobs/aira/apply?ref=DEMO-ADVISOR-001) also works on the normal local development server. Its signed-in admissions admin reviews entries under **Admission verification → PBA demo applications**. Verified enrollment and payment qualify a referred student for the sample ₹1,000 incentive, due by the 10th of the next month. Recording a full refund removes the incentive. This intake uses its own local SQLite records.

### Journey scenario admissions

Open **Scenario controls** in the participant workspace and copy its demo review reference. From the project root, list the records and use the displayed admission reference and revision.

```sh
npm --prefix admin run review:demo -- list WORKSPACE
npm --prefix admin run review:demo -- verify WORKSPACE ADMISSION REVISION
npm --prefix admin run review:demo -- reverse WORKSPACE ADMISSION REVISION "Duplicate confirmed by demo reviewer"
```

Refresh My Admissions, My Earnings or My Journey after a review. List again after each change to get the current revision. The local operator command reads the isolated SQLite demo database. Participant browser actions can submit an admission for review. Verification and reversal require the operator command or a preconfigured scenario.

## Levels and routes

All views use the existing `/sites/jobs/gateway` route. The examples below are query strings for that route after opening the demo.

| Level | Contents |
| --- | --- |
| 1 · Welcome to NICEJOBS | Five missions covering the introduction, profile, monthly target, earning model and orientation assessment. |
| 2 · AIRA Startup Skool | Thirteen missions covering PBA, Academic Advisor training and practice, guidelines, assignment, outreach, counselling, applications and the one-, two- and three-admission milestones. |
| 3 · Nidus Academy | Twelve missions covering defence career information, mentor training, student and parent practice, readiness, assignment, outreach and admissions. |
| 4 and 5 · Future Opportunity | Two individually configurable mystery cards. Their fixture entries contain teaser text and no roles, rates or eligibility rules. |

| Screen | Example |
| --- | --- |
| Today, map, level | `?view=home` · `?view=journey-map` · `?view=level-details&level=level-2` |
| Missions, mission, task | `?view=missions` · `?view=mission-details&mission=l2-m03` · `?view=mission-details&mission=l2-m03&task=l2-m03-t1` |
| Training, AI Mentor | `?view=training-resources` · `?view=practice-room` |
| Opportunity, agreement | `?view=opportunity-details&level=level-3` · `?view=opportunity-agreement&level=level-3` |
| Tracker, earnings | `?view=admission-tracker` · `?view=earnings-overview` |
| Plan, review, history | `?view=vision` · `?view=monthly-review` · `?view=monthly-review&month=2026-11` |
| Profile, help | `?view=worker-profile` · `?view=worker-help` |

The twelve presets cover registration, onboarding, completed Level 1, active AIRA training, one through three verified AIRA admissions, Nidus unlocked, both assignments active, five verified admissions, target achieved and a new monthly cycle. Both five-admission examples reach Rahul’s ₹50,000 target. The five-admission preset also has a sixth application pending review.

The participant and demo maps share a Three.js mountain garden. A fixed perspective camera frames the five flagpoles along a stone trail. The garden includes modeled cherry trees, a snowcapped mountain, a timber shrine, torii, bridge and water. Each fabric flag displays its current level status. Day and night use different lighting and skies. Browsers without WebGL 2 can open the levels in the list. The standalone [mountain garden model](../client/public/images/journey/cherry-blossom-mountain.glb) includes the daylight geometry, embedded textures, a trail camera and a looping flag animation. It shows the demo with Level 2 active.

## Architecture and files

The existing Next.js gateway selects the participant workspace. Its sidebar already links to the journey map, missions, training, practice, admission tracker, profile, earnings and monthly review. The live service layer uses Prisma with PostgreSQL for participant records, assignments, admissions and wallet entries. The demo uses the same gateway, shell and query-based navigation. It persists fictional records independently.

| Location | Responsibility |
| --- | --- |
| `admin/dev.mjs`, `seed-demo.ts`, `scenario-controls.tsx`, `package.json` | Local launcher, template seed command, entry form and scenario switcher. |
| `seed-data/nicejobs/catalog.ts`, `media/` | Participant, opportunities, level definitions, instructions, prerequisites, tasks, learning materials, quizzes, scripted AI Mentor conversations and a locally bundled captioned video. |
| `seed-data/nicejobs/engine.ts` | Typed assignments, enquiry and application records, verification evidence, progress timestamps and monthly cycles. Derives mission and task status, required progress, earnings and unlocks. |
| `seed-data/nicejobs/policy.ts`, `scenarios.ts` | Configurable cumulative incentive tiers and deterministic scenario builders that replay the same rules as user actions. |
| `server/services/demo/`, `server/view-actions/demo.ts`, `ssr-function.ts` | Development and host gates, local storage, CSRF-checked server actions and the public action exports. |
| `server/views/sites/[site]/gateway/page.tsx`, `server/views/app/nicejobs/demo-*.tsx` | Opt-in dispatch, journey and task details, participant screens, finance and tracker data binding. |
| Existing overview, mission, training and dashboard components under `server/views/app/nicejobs/` and `client/src/app/app/nicejobs/` | Shared Today and earnings cards, admission filters, sidebar, mission layout and list, flagged map, training library, practice room and HeroUI controls. |
| `client/src/app/sites/[site]/gateway/demo-media/[asset]/route.ts` | Session-gated local video and captions, including range requests. |
| `server/tests/nicejobs-demo-*.test.ts` | Domain rules, navigation, isolated storage and production gating. |

<details>
<summary>Implementation file index</summary>

- `admin/` — `dev.mjs`, `package.json`, `README.md`, `scenario-controls.tsx`, `seed-demo.ts`, `tsconfig.json`.
- `seed-data/` — `tsconfig.json`, `nicejobs/catalog.ts`, `nicejobs/engine.ts`, `nicejobs/policy.ts`, `nicejobs/scenarios.ts`, `nicejobs/media/welcome.mp4`, `nicejobs/media/welcome.vtt`.
- `server/` — `package.json`, `tsconfig.json`, `vitest.config.mts`, `scripts/link-client-dependencies.mjs`, `services/demo/{access,month,storage}.ts`, `view-actions/{demo,ssr-function}.ts`, `views/sites/[site]/gateway/page.tsx`.
- `server/views/app/nicejobs/` — `demo-dashboard.tsx`, `demo-finance.tsx`, `demo-journey.tsx`, `demo-mission-detail.tsx`, `mission-activity.tsx`, `overview-journey.tsx`, `overview-opportunity-training.tsx`, `overview-opportunity.tsx`, `overview-progress.tsx`, `overview-support.tsx`.
- `client/` — `tsconfig.json`, `src/lib/overview-navigation.ts`, `src/app/sites/[site]/gateway/demo-media/[asset]/route.ts`.
- `client/src/app/app/nicejobs/` — `dashboard-header-tools.tsx`, `dashboard-shell.tsx`, `demo-level.module.css`, `journey-flags.tsx`, `journey-map-view.tsx`, `overview-journey-missions.tsx`, `overview-opportunity-practice.tsx`, `recorded-lesson.tsx`.
- Journey scenery and flags in the same client directory — `journey-garden-*.ts`, `journey-flags.module.css`, `journey-map-view.module.css`, `journey-markers.ts` and `journey-terrain.ts`. The surface textures and standalone GLB live in `client/public/images/journey/`.
- Tests — `client/tests/overview-navigation.test.ts`, `client/tests/journey-garden.test.ts`, `server/tests/nicejobs-demo-engine.test.ts`, `server/tests/nicejobs-demo-isolation.test.ts`, `server/tests/nicejobs-demo-navigation.test.ts`.

</details>

**Storage.** The seed command creates the ignored `server/.local/nicejobs-demo/rahul-v1.db`. Templates are keyed by scenario and month. Each browser receives a random HttpOnly session identifier for its own progress snapshot. Reseeding refreshes templates and preserves active sessions. Writes check the snapshot revision inside a SQLite transaction to prevent conflicting updates across tabs. Fixture IDs are deterministic within a session.

**Incentives.** The shared demo policy covers eligible verified admissions across AIRA and Nidus. Cumulative entitlement reaches ₹24,000 at three, ₹36,000 at four, and ₹50,000 at five. From five through ten verified admissions, the cumulative total equals ₹10,000 times the count. Higher counts await an explicit published rule. A reversal recalculates the tier for that recognition month. The local reviewer command and scenario presets never transfer money.

**Scope.** The gateway and demo actions require development mode, `NICEJOBS_DEMO=1` and a loopback host. The launcher supplies these settings. Live authentication, approved incentive policies and payment services keep their existing paths. AI Mentor rehearsals use scripted responses. The local reviewer command represents the fictional admissions desk. No external AI, admissions or payout provider is contacted.

Run the project checks from the root with `npm --prefix server run typecheck`, `npm --prefix server run lint`, `npm --prefix server test` and `npm --prefix server run build`.
