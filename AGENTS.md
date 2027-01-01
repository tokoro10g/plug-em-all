# AGENTS.md — Plug 'Em All! (全部挿したい！)

Guide for AI coding agents working in this repository.

## Project Overview
* **Title:** Plug 'Em All! (`全部挿したい！`)
* **Genre:** 3D spatial optimization & time-attack browser puzzle game
* **Stack:** Vite + TypeScript + Three.js + Vitest (zero extra UI frameworks)
* **Live URL:** https://tokoro10g.github.io/plug-em-all/ (auto-deployed from `main` via `.github/workflows/deploy-pages.yml`)
* **Design Docs:**
  * [`docs/GDD.md`](docs/GDD.md) — Current game design, excluded mechanics, stage roadmap, achievements
  * [`docs/POWER_STRIP_VARIATIONS.md`](docs/POWER_STRIP_VARIATIONS.md) — Real-world outlet/strip reference notes

---

## Directory Structure
```text
index.html              # All static DOM (HUD, overlays, modals); main.ts binds by element ID
vite.config.ts          # base './' (relative assets for Pages), dev server on :5173 with host: true
src/
  core/
    orientation.ts      # Exact 24-state integer 3x3 rotation matrix helpers
    types.ts            # Pure TS domain types (StageDefinition, AdapterDefinition, etc.)
    parts.ts            # Reusable plug & adapter factory catalog
    stages.ts           # Main stage definitions (`STAGES`), colors, surface themes, rank thresholds
    stageThemes.ts      # Generated-stage palettes + cosmetic USB finishes (independent PRNG)
    collision.ts        # 3D AABB collision (plugs, cables incl. faded tail, strip body, cord, desk)
    boardEvaluator.ts   # Multi-pass board evaluation (seating, orientation, interference, chains)
    gameState.ts        # GameStateManager: snap, rotate, daisy-chain, timer, rank, events
    achievements.ts     # SPECIAL_ACHIEVEMENTS registry (runtime + solver verification)
    storage.ts          # localStorage persistence (progress, bests, stats, achievement counts)
    i18n.ts             # JP/EN strings, language persistence, stage titles, SNS share intents
    solver.ts           # Single-port parallel & multi-port/daisy-chain exact solver
    solverKernel.js     # Fast flat-array search kernel used by worker threads (+ .d.ts)
    solverFormat.ts     # Human-readable solver reports
    seededRandom.ts     # Deterministic PRNG and date-key helpers
    generatorProfiles.ts# Frozen generator versions (v1/v2/v3) and feature flags
    stageGenerator.ts   # Procedural random stage generator (frozen per version)
    dailyGenerator.ts   # Daily boards: parameterized strips and themes
    randomLink.ts       # `#r=` share-hash encode/parse
    dailyClient.ts      # `#d=` hash, date rules, fetch of pre-generated daily JSON
    difficulty.ts       # 1–5 star rating (exact solver rate or Monte Carlo estimate)
  scene/
    StageScene.ts       # Three.js viewport, raycast picking, drag/snap, camera
    dropTargetFinder.ts # Pure screen-space snap target selection
    cameraMath.ts       # Pure fit/zoom/snap-radius math
    cameraPresets.ts    # Per-stage intro camera (keyed by stage ID) + clear showcase angle
    restingPose.ts      # Resting orientation of unplugged adapters
    powerStripBuilder.ts# Strip housing, D-shape 3-pin sockets
    surfaceTextures.ts  # Procedural desk/floor CanvasTextures
    surfaceAtmosphere.ts# Per-surfaceTheme lighting/fog
    plugBuilder.ts      # Plug/adapter 3D models, USB print, 2P-3P ground wire, highlights
    plugGeometry.ts     # Shared geometries, cables, blades, outline scales
    collisionOverlay.ts # Debug visualization of collision boxes
    partsGallery.ts     # Dev-only synthetic stage showing parts
    megaAssembly.ts     # Huge daisy-chain assembly generator (`?mega` sandbox)
    OpeningController.ts# Opening gate/demo animation and shared-stage landing gate
    TutorialController.ts# Live-3D animated Stage 1 tutorial
    ResultEffects.ts    # 2D canvas confetti/sparks FX (result screen & in-game power sparks)
    resultCardRenderer.ts# Offscreen 1200x630 PNG result card renderer for SNS sharing
  ui/                   # DOM controllers split out of main.ts
    backGuard.ts        # Browser/OS Back interception during stages, View board, title peek
    dailyBar.ts         # Title daily bar + unlock rule
    issuePins.ts        # Floating collision/orientation warning pins
    resultSequence.ts   # Result bonuses, texts and reveal animation
    shareActions.ts     # Share / copy / download buttons
    statsRenderer.ts    # Stats modal
    titlePeek.ts        # Title-screen board peek, reroll, screenshot
    megaSandbox.ts      # `?mega` slider panel
    partsGalleryBar.ts  # `?gallery` filter bar
  workers/
    randomGenerator.worker.ts # Generates random stages off the main thread
  audio/
    sfx.ts              # Web Audio procedural sound effects (powered-count-pitched snap, rotate, clear, slam)
  main.ts               # App shell, screen state machine, URL routing, wiring of controllers
  style.css             # UI styling (M PLUS Rounded 1c, AA hints, mobile/iPad safe rules)
  (*.test.ts)           # Vitest tests sit next to sources in core/, scene/ and ui/
scripts/
  verify-stages.mjs     # Exhaustive solver + special achievement solvability checker
  sweep-stage.mjs       # Parameter sweep & hypothesis testing CLI helper
  solver-worker.mjs     # Node worker_threads entry for verify-stages
  generate-daily.mjs    # Pre-generates public/daily/*.json and index.json
  sync-daily.mjs        # Copies daily JSON from the `daily-data` branch into public/daily/
  post-daily.mjs        # Announces today's (JST) daily via IFTTT webhook
  daily-screenshot.mjs  # Playwright capture of the live daily board for the post image
docs/
  GDD.md
  POWER_STRIP_VARIATIONS.md
public/
  daily/                # Git-ignored copy of the daily-data branch (`npm run sync-daily`)
  ogp.jpg               # 16:9 SNS share banner image
  favicon.svg
  x-icon.png            # App icon, also overlaid on daily post images
daily-shot/             # Local screenshot output (git-ignored)
```

---

## Common Commands
```powershell
npm run dev            # Start Vite dev server
npm test               # Run all Vitest unit tests (src/**/*.test.ts)
npm run test:watch     # Vitest in watch mode
npm run build          # Type-check (tsc, src/ only) and build production bundle
npm run preview        # Serve the production build
npm run verify-stages  # Verify all 5 stages (solution counts, rates, special achievements)
npm run sync-daily     # Fetch daily JSON (needed to play dailies locally; run before generate-daily)
npm run generate-daily -- --days 14   # Also: --start YYYY-MM-DD, --force (default 7 days)
node scripts/post-daily.mjs --date YYYY-MM-DD --dry-run   # Preview the daily SNS post text
npm run sweep-stage -- --stage stage-2 --set top-ac-gap=0.78,0.86 --target-rate 10 --sort
npm run sweep-stage -- --spec ./path/to/sweep.mjs --target-rate 15 --sort
```

---

## Game Modes, URLs & Persistence
* **Main stages:** `STAGES` is `[stage-1, stage-2, stage-3, stage-4, stage-6]`. There is no `stage-5`: ID `stage-6` displays as STAGE 5 and keeps its ID for saves and camera presets. Never renumber IDs.
* **Daily challenge (`#d=YYYY-MM-DD`):** pre-generated JSON, unlocked after all main stages are cleared. The title bar lists dates up to the player's local today; shared links allow today + 1 (JST posts opened from earlier timezones).
* **Random stage (`#r=v<N>-<code>-<seed>`):** generated in the browser by the worker; old links must keep reproducing the same board.
* **Shared-link gate:** players who haven't unlocked daily get a gate (tutorial / stages / play anyway) instead of jumping straight in.
* **Dev server only:** `?gallery=1` (parts gallery), `?mega` (huge assembly sandbox), `?preview-gate` (force the shared-link gate), `window.__PLUG_DEBUG__` (`getCoords`, `getSnapshot`, `goToTutorialStep`, and scripted moves `plug(id, {socket} | {adapter, port})`, `unplug(id)`, `rotate(id)`, which work only while playing); all daily dates, including future ones, are unlocked.
* **Persistence:** progress lives in `localStorage` key `plug-em-all.progress.v1`, keyed by stage ID (`daily-YYYY-MM-DD` for dailies). Don't break existing saves when changing the schema or IDs.

---

## Daily Generation & Automation
| Workflow | Trigger | What it does |
| :--- | :--- | :--- |
| `deploy-pages.yml` | push / PR to `main`, manual | `npm test`, `npm run sync-daily`, `npm run build` (job `build`, a required check); deploys on non-PR runs. Does not run `verify-stages`. |
| `generate-daily.yml` | Sundays 00:00 UTC, manual | Generates upcoming dailies (default 14 days; manual `days` accepts any positive integer, today onward, skipping existing dates), pushes them to `daily-data` and starts `deploy-pages.yml` |
| `post-daily.yml` | 22:30 UTC (07:30 JST), manual (`date`, `dry_run`) | Checks the JSON is live, screenshots the board, pushes the image to `images/` on `daily-data`, calls IFTTT (`IFTTT_WEBHOOK_KEY`, `IFTTT_EVENT_NAME` secrets) |

* **Daily data lives on the `daily-data` branch**, not on `main`, so automation never needs to bypass the `main` ruleset. `public/daily/` is git-ignored. To change published JSON by hand, commit to `daily-data` and re-run `deploy-pages.yml`. Treat that branch as untrusted data: `sync-daily.mjs` only copies date-named files and `index.json`. A `GITHUB_TOKEN` push triggers no workflows, hence the explicit `gh workflow run`.
* **Daily JSON is a frozen `StageDefinition` snapshot** rendered by current code: keep `types.ts` changes backward compatible. Existing dates are skipped unless `--force`; don't force-regenerate published dates (changes boards players already cleared).
* **Daily boards** come from `dailyGenerator.ts` (parameterized strip families × daily themes). Published boards are JSON snapshots, so it can change freely. `stageGenerator.ts` now serves random links only (its `v1` prefix is `'plug-em-all-v3'`, despite the name): keep it frozen and gate new parts/RNG calls there behind `GeneratorFeatures`.
* `generate-daily.mjs` and `post-daily.mjs` load `src/core/*.ts` through Vite SSR, so those modules must stay Node-loadable.
* `daily-screenshot.mjs` drives the **live** site and depends on `#btn-shared-gate-play`, `#hud-top`, `#countdown-overlay`, `.game-frame` and `#viewport`; update it when changing that DOM or the shared-link flow. Playwright is installed ad hoc in CI (`npm i --no-save playwright`), not in `package.json`.
* `daily-data` holds the daily JSON (`public/daily/`) and post images (`images/`); don't delete or force-push it. The old `daily-images` branch is kept only so already-posted image URLs keep working.

---

## Important Conventions & Gotchas
1. **Pure Core Logic:** Keep `src/core/` free of Three.js / DOM dependencies so `vitest` and `scripts/verify-stages.mjs` run fast in Node. Browser APIs used there (`localStorage`, `fetch`, `import.meta.env`) must stay guarded or injectable.
2. **Excluded Mechanics (Intentional):**
   * **NO wattage (`requiredWatts` / `maxWatts` / `underpowered`)** — completely removed by design.
   * No 45° plugs, no polarized 2-pin plugs, no flexible cable bending, no non-AC conversion adapters (e.g. USB-A↔C). (USB-C ports/cables and rigid L-shaped connectors are supported.)
3. **Adding a New Special Achievement:**
   * Register it in `SPECIAL_ACHIEVEMENTS` in `src/core/achievements.ts`.
   * It automatically wires into: runtime clear evaluation, result screen shimmer chips, Stats modal (`???` when count is 0), `npm run verify-stages`, and `npm run sweep-stage`.
   * Mark play-skill achievements (not determined by final geometry) with `skillBased: true`.
4. **3D Coordinates & Screen Layout:**
   * Default camera looks from `+X` toward `-X`. On screen: **Left = `+Z`**, **Right = `-Z`**, **Top = `-X`**.
   * Standard stage layout (Stages 3–6): Adapters/Chargers on Left (`+Z`), Power Strip at Center (`Z = 0`), Required Devices on Right (`-Z`) so cables trail cleanly into open space.
   * Leave generous clearance between any side-facing socket (`normal.z < -0.5`) and resting desk objects.
5. **Snapping & Multi-Story Towers:**
   * `StageScene.findNearestDropTarget()` (selection logic in `dropTargetFinder.ts`) uses **camera-projected screen-space pixel distance** (NOT XZ distance) so 1st-floor and 2nd-floor ports on stacked triple taps never steal snaps from each other.
   * `finishDrag()` intentionally ignores re-drops onto the exact same socket/port (no move increment).
6. **Hosted Plug Visual Offset:**
   * In `StageScene.syncAdapter()` / `syncDevice()`, compute misalignment against the child's **own** host port orientation (`isOrientationAcceptedByAdapterPort`), NOT propagated `evaluation.status === 'wrong_orientation'`, so seated USB cables stay pushed in when the parent charger is upside down.
7. **2-Pin vs 3-Pin Outlet Geometry:**
   * Grounded 3-pin sockets (`supports3Pin !== false`) use NEMA 5-15R **D-shaped ground holes** (rounded arch facing the two vertical slots) with slots at `z = -0.06`.
   * 2-pin-only sockets (`supports3Pin === false`) center the two blade slots at `z = 0`.
8. **White Part Highlights:**
   * Include any AC port `plateMat` in `bodyMaterials` inside `plugBuilder.ts` so hover/select/conflict glow isn't covered by faceplates. Light/white parts use deeper cyan-blue emissive (`0x0284c7`) for contrast.
9. **Mobile & iPad Safari Performance / Rendering:**
   * Keep `renderer.setSize(w, h, false)` + `ResizeObserver` + `visualViewport` guards intact.
   * Avoid heavy 3D environment props; use tiny procedural `CanvasTexture`s (`surfaceTheme`) in `surfaceTextures.ts`.
   * Use `M PLUS Rounded 1c` (`>= 15px` where practical), `touch-action: manipulation`, and avoid `backdrop-filter` directly over WebGL.
10. **Stage Title Format & Tests:**
    * `getStageDisplayTitle()` strips leading `STAGE N:` automatically.
    * Updating Stage 1's JP/EN title requires updating the assertion in `src/core/i18n.test.ts`.
11. **Git / Branching Hygiene:**
    * Windows LF/CRLF is normalized by `.gitattributes` (`* text=auto eol=lf`).
    * After changing `src/core/`, stages, or achievements, run `npm test`, `npm run build`, and `npm run verify-stages`.
    * `main` is branch-protected — always create feature branches from `origin/main` and open PRs (never push directly to `main`). Merging needs one approval, resolved review threads and a passing `build` check.
12. **PR Workflow & Review Loop Tips:**
    * Write PR titles and bodies in **English** to avoid Windows PowerShell 5.1 encoding/mojibake issues. For `gh pr create` / `gh pr edit`, write the markdown body to a temporary UTF-8 file and pass `--body-file <path>` instead of inline `--body "..."` (PowerShell treats backticks `` ` `` inside double-quoted strings as escape characters); when using `gh api`, pass a UTF-8 JSON file with `--input`.
    * Keep `gh pr ...` / `gh api ...` commands standalone (avoid chaining with `;`) so prefix-based command allow rules match cleanly.
    * After opening a PR, spawn one dedicated `GPT Terra (Medium)` or `Gemini Hydrogen (Medium)` subagent per PR (use `GPT Luna` instead if the PR is simple enough, e.g. docs, strings, or a small localized fix) with an isolated worktree (`Workspace: "share"` or `git worktree`). Give it the steps below. It never merges.
      1. Read the state: `gh pr view <N> --json state,headRefOid,reviewDecision,reviews`, then the threads:
         ```powershell
         gh api graphql -F owner='{owner}' -F repo='{repo}' -F n=<N> -f query='query($owner:String!,$repo:String!,$n:Int!){repository(owner:$owner,name:$repo){pullRequest(number:$n){reviewThreads(first:100){nodes{id isResolved path comments(first:20){nodes{author{login} body}}}}}}}'
         ```
      2. **Stop and report** if `state` is `MERGED` or `CLOSED`, or if no thread is unresolved and either `reviewDecision` is `APPROVED` or the latest `copilot-pull-request-reviewer` review has `commit.oid` equal to `headRefOid` and says `Approval recommended`. Copilot reviews are always `COMMENTED`, so never wait for it to approve.
      3. For each unresolved thread, fix valid issues, run `npm test` and `npm run build` (skip for docs-only changes), commit and push. Then reply with the commit SHA (or why nothing changed) and resolve:
         ```powershell
         gh api graphql -f query='mutation($t:ID!,$b:String!){addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId:$t,body:$b}){comment{url}}}' -f t=<THREAD_ID> -f b='Fixed in <SHA>.'
         gh api graphql -f query='mutation($t:ID!){resolveReviewThread(input:{threadId:$t}){thread{isResolved}}}' -f t=<THREAD_ID>
         ```
      4. Otherwise wait, then go back to step 1 (also after a timeout, exit status 8; give up after three in a row):
         ```powershell
         gh event listen --resource <PR_URL> --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1 --timeout 10m
         ```
    * Always use the `tokoro10g` GitHub CLI account.
    * **Never rebase or `--force-with-lease` push a PR branch while a review-watcher subagent is active** without first running `git fetch origin <branch>` and integrating any remote review-fix commits (or waiting for/stopping the subagent first). Fetching only `origin main` leaves `origin/<branch>` stale and lets `--force-with-lease` silently overwrite the subagent's review-fix commits.
    * For 3D visual/geometry tweaks, confirm locally in `?gallery=1` (or dev server) before pushing so Copilot review isn't triggered prematurely on WIP visuals.
13. **Proactive Review Checklist (Lessons Learned):**
    * **i18n & Dead Literals:** Put all user-facing UI strings in `src/core/i18n.ts` (`UIStrings`) — avoid inline `lang === 'ja' ? ... : ...` ternaries in UI/scene modules. Use typed `issueCode` and explicit ID checks (`isSwitchObstacleId()`) instead of substring matching (`includes('switch')`) or unreachable fallback `reason` strings. Keep `src/core/parts.ts` as the single source of truth for part catalog names.
    * **3D Mesh & Cable Continuity:** Keep 3P ground-pin enclosures/ridges concentric with the actual pin & D-hole (`z = 0.21`), orient cable cylinders along each box's dominant axis, and match curved neck radius/cross-section/material with `buildStraightFadingCable()` (use `CubicBezierCurve3` for exact C1-continuous end tangents).
    * **Generator Versioning & Determinism:** Never mutate existing `GENERATOR_PROFILES` (`v1` / `v2`) RNG prefixes, `fallbackRngPrefix`, or RNG call order — add a new version key (e.g. `'v3'`) when changing part pools or layout rules, and keep profiles deep-frozen.
    * **Accessibility & Contrast:** Verify contrast on both light card surfaces and dark title-screen backgrounds (e.g. custom scrollbars, highlights, badges).
    * **CI Test Speed:** GitHub Actions 2-vCPU runners are 3–5× slower than local dev machines — avoid exceeding Vitest's default 5s timeout on exhaustive-solver tests (keep fixtures small or set an explicit timeout).
    * **Dead Export Hygiene:** Before deleting exports flagged by `knip`, always check `scripts/*.mjs` as well as `src/`.

14. **Adding a Stage or Part:**
    * Stage: add to `STAGES` with a new, stable ID; add an intro preset in `cameraPresets.ts`; then `npm run verify-stages`. Its count also gates the daily unlock.
    * Part: add a factory in `parts.ts`, its mesh in `plugBuilder.ts`, and a gallery entry in `partsGallery.ts`. The gallery's `NEW (n)` tab also needs its label in `partsGalleryBar.ts` and the pre-placement in `main.ts` (`mountGalleryFilter`). Use it in the generator only via a new profile version.
15. **Two Solver Paths:** `verify-stages` runs stages with multi-port or AC-port adapters through `analyzeStageSolutions()` (single-threaded) and others through `solverKernel.js` workers. Check rule changes against both, plus `boardEvaluator.ts`.
16. **Screen State & Back Button:** `main.ts` owns `AppScreen`. New guarded states must `backGuard.arm()` / `disarm()` and be included in `isGuardedScreen`.
17. **Documentation Language:** Write `README.md`, `AGENTS.md` and `docs/` in English (Japanese only for in-game titles and strings). Update `docs/GDD.md` when stages, rules, modes or achievements change.

---

## Attribution / Derivatives
If you create a derivative work, fork, or adaptation based on this repository, please include clear credit to the original author (**© 2026 Tokoro**) and a link back to the original repository: https://github.com/tokoro10g/plug-em-all
