# Registration introduction

11 December 2026

The language picker, player and completion view share the existing registration card, theme tokens, buttons, feedback and motion. The player styles moved from the landing stylesheet into a dedicated module for `/sites/jobs/signup/introduction`.

| View | What changed |
| --- | --- |
| Language selection | A visible field label and loading status accompany the existing language, recording format and duration. The skip action names its destination. Returning from the player restores the selection and keyboard focus. |
| Playback | The recording header shows language, format and duration. Play, pause and speed have visible labels. Photos have 44px targets and stay still during playback when reduced motion is enabled. Play can retry a failed media load. |
| Completion | Verified, partial and unverified playback each explain the outcome. The available actions match the saved state. Replay starts a fresh session. |

## Local verification

| Check | Result |
| --- | --- |
| Production build | Passed compilation, TypeScript checks and generation of all three static pages. |
| Static checks | ESLint passed for all four changed TypeScript files. Git found no whitespace errors. |
| Automated tests | 524 tests passed across 95 files. The registration entry test also checks the visible language label, loading message and skip destination. |
| Responsive layout | All 24 combinations passed in Chrome. Each of the three views fit at 360, 768, 1024 and 1440px in light and dark mode. Visible player buttons had accessible names and measured at least 44px in both dimensions. |
| Contrast | The lowest ratio across 112 sampled text and background pairs was 6.11:1. |
| Language selection and playback | Checked the five published audio choices, 44px options, keyboard open and Escape, focus restoration and retained language. Played English audio, forced a media-load failure and retried. Checked play, pause, speed, 10-second seeking and manual photo selection. |
| Published video | A separate fixture selected the bundled English video. It played, paused, sought forward ten seconds and fit at 360px. |
| Empty catalog | With all five recordings unpublished in the disposable database, the screen offered a single registration action and opened signup. |
| Recovery | A failed catalog request exposed a working retry. Expiring the local playback session before the recording ended showed the verification error and allowed the applicant to continue with an explicit skip. |
| Completion and signup | Played the Kannada recording to its natural end, replayed and sought to the end to exercise partial credit. Verified that both completion and skip opened signup. Also skipped directly from language selection. |

Checks used local Chrome and disposable PostgreSQL records. The responsive matrix used the audio player. Manual screen-reader and physical-device testing remain outside these results.

## Changed files

- [Registration introduction](../../client/src/app/sites/jobs-ui/start-now.tsx)
- [Photo carousel](../../client/src/app/sites/jobs-ui/intro-carousel.tsx)
- [Introduction styles](../../client/src/app/sites/jobs-ui/introduction.module.css)
- [Previous location of the player styles](../../client/src/app/sites/jobs-ui/landing.module.css)
- [Shared choice field](../../client/src/components/ui/choice-field.tsx)
- [Registration entry tests](../../client/tests/nicejobs-signup-entry.test.ts)
- [Coverage checklist](theme-coverage.md) and this report
