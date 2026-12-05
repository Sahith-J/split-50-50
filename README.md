# Split 50 — V0.4

**The line moves. Tap when you think the shape is split into equal areas.**

## Run locally (no Reddit account needed)

Requires Node.js 24 and npm.

```bash
npm ci
npm run dev:local
```

Open the URL printed by Vite (normally http://localhost:5173/game.html).
The local preview saves one attempt per browser per UTC day and does not invent other
players or leaderboard data. For repeated development testing only, clear the
site's localhost storage using browser developer tools. This cannot reset a Reddit attempt.

## Playtest on Reddit

The app slug in `devvit.json` is now `split-50-50`. The old hardcoded
`codingwithme101_dev` target has been removed. Select the test subreddit for
the Split 50/50 app when the CLI prompts. If that app is still archived,
restore it before playtesting or uploading.

```bash
npm run login
npm run dev
```

Follow the Devvit CLI link to the test subreddit. Use the moderator menu's
**Create Split 50 post** action if a post hasn't been created on install.
The feed preview opens the expanded daily game.

## Gameplay

- One daily challenge per Reddit account per installed subreddit, resetting at midnight UTC.
- Five distinct shapes chosen without replacement from 32 outlines. Banana, television,
  star, rocket, guitar, sailboat, umbrella, whale and more.
- Everyone sees the same shapes, angles and speeds for a given UTC date.
- Six seconds per shape. After the time expires, the round is marked TIMEOUT and earns zero points. The next round begins only when the player presses Next Shape (or opens the next unfinished round).
- Sweep traversal times: 2.8, 2.45, 1.65, 1.2 and 0.8 seconds. Later rounds are much faster.
- The deadline is persisted when each round starts. Refreshing, closing the page or opening a second tab does not extend it. A 400 ms server grace covers in-flight clicks near the deadline.
- Every cut is stored immediately; interrupted attempts resume at the next unsaved
  round, with any started timer still running. Completing the five cuts locks that day's attempt.
- Score = 1,000 × (1 − |left area % − 50| / 50), rounded to the nearest integer.
- Each result shows the area percentages; a complete run shows total score, all-time personal best,
  rank, number of finishers, and percentage of other finishers strictly beaten.
  Tied scores are not counted as wins; the sole finisher sees no comparison percentage.
- Refresh ranking to see updated comparison and copy the scorecard to share.

## Split² — daily bonus

- Unlocked once all five daily shapes are finished, even if some timed out.
- Three additional distinct shapes selected daily, excluding the main five.
- One bonus attempt per account per day, with independent results and personal best.
- Two cuts per shape: lock the first moving line, then lock the second.
  The first stays visible. The second sweeps at a different angle; the directions
  are randomized daily and are not restricted to horizontal or vertical cuts.
- Both locks share a six-second countdown. First-line traversal times are
  0.90, 0.75 and 0.60 seconds; second-line times are 0.76, 0.62 and 0.49 seconds.
  Timeout before the second lock earns zero for the shape.
- Aim for four pieces near 25% each. Uneven shapes need not be perfectly quarterable.
  Each result shows all four percentages. Score = 1,000 ×
  (1 − sum of the four absolute deviations from 25% / 150), rounded and clamped.
  Maximum bonus total: 3,000; it does not affect the main 5,000-point challenge.
- Bonus-only daily rank, percentile, finisher count, personal best, and shareable scorecard.
- Both locks, the timer, and final scores persist server-side; reopening cannot reset them.

## Verify/build

```bash
npm run test:unit
npm run test:types
npm run lint
npm run build
```

Only when ready to upload:

```bash
npm run deploy
```

This source has not been deployed or published. If updating a live daily challenge, deploy at a UTC-day boundary to avoid mixing runs made under different timing rules.

## Architecture

- `src/shared/shapes.ts`: 32 simple, single-outline silhouettes.
- `src/shared/engine.ts`: deterministic selection, movement, clipping and area scoring.
- `src/shared/daily.ts`: shared daily service and score comparison; immutable cuts.
- `src/client/daily-client.ts`: real API or explicitly local preview adapter.
- `src/client/game.tsx`: daily game lifecycle, result screen, retry/resume.
- `src/client/Sweep.tsx`: animated SVG board.
- `src/client/splash.tsx`: Reddit feed preview.
- `src/server/routes/api.ts`: authenticated daily endpoints.
- `src/server/core/daily-store.ts`: Redis write-once cuts, sorted-set ranking and personal best.
- `src/shared/bonus.ts`: deterministic bonus shapes, four-area geometry, scoring, and sequential timed locks.
- `src/client/BonusGame.tsx`, `BonusBoard.tsx`: bonus UI and animated board.
- `src/server/routes/bonus.ts`, `src/server/core/bonus-store.ts`: unlocked-only bonus API and immutable Redis records.
- `src/server/core/ranking-store.ts`: shared ranking logic with independent namespaces.
- `tests/engine.test.mjs`, `tests/bonus.test.mjs`: geometry, unique selection, scoring and attempt-flow tests.

## Important limits

Devvit Redis is scoped to the subreddit installation. Rankings are shared among
players in that subreddit, not across all Reddit communities. Cut and daily ranking
records expire after 30 days; the highest personal-best score is retained.

The server trusts the Reddit context for identity and the UTC server clock for the date and per-round deadline.
It atomically saves each round start, each line lock, and the final cut or timeout, rejects late cuts, and recalculates points from the submitted cutting position. This protects against normal replays and duplicate
submissions, but a modified client could still forge the cutting position. A stronger
anti-cheat design is a future improvement. Live Reddit/Redis behavior must be confirmed
with the Devvit playtest before public release.
