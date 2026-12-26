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
src/
  core/
    orientation.ts      # Exact 24-state integer 3x3 rotation matrix helpers
    types.ts            # Pure TS domain types (StageDefinition, AdapterDefinition, etc.)
    parts.ts            # Reusable plug & adapter factory catalog
    stages.ts           # Stage 1–6 definitions, colors, surface themes, rank thresholds
    collision.ts        # 3D AABB collision (plugs, solid cable segments, strip body, desk)
    gameState.ts        # GameStateManager: snap, rotate, daisy-chain, timer, rank, events
    achievements.ts     # SPECIAL_ACHIEVEMENTS registry (runtime + solver verification)
    storage.ts          # localStorage persistence (progress, bests, stats, achievement counts)
    i18n.ts             # JP/EN strings, stage title formatting, SNS share intent builders
    solver.ts           # Single-port parallel & multi-port/daisy-chain exact solver
    solverKernel.js     # Fast flat-array search kernel used by worker threads
    *.test.ts           # Vitest unit tests
  scene/
    StageScene.ts       # Three.js viewport, raycast picking, screen-space snap, clear camera
    powerStripBuilder.ts# Procedural desk/floor textures, strip housing, D-shape 3-pin sockets
    plugBuilder.ts      # Plug/adapter 3D models, USB-A print, 2P-3P ground wire, highlights
    TutorialController.ts# Live-3D animated Stage 1 tutorial
    ResultEffects.ts    # 2D canvas confetti/sparks FX (result screen & in-game combo)
    resultCardRenderer.ts# Offscreen 1200x630 PNG result card renderer for SNS sharing
  audio/
    sfx.ts              # Web Audio procedural sound effects (snap combo, rotate, clear, slam)
  main.ts               # App shell, HUD, Title/Tutorial/Stats/Result modals, SNS share
  style.css             # UI styling (M PLUS Rounded 1c, AA hints, mobile/iPad safe rules)
scripts/
  verify-stages.mjs     # Exhaustive solver + special achievement solvability checker
  sweep-stage.mjs       # Parameter sweep & hypothesis testing CLI helper
  solver-worker.mjs     # Node worker_threads entry for verify-stages
docs/
  GDD.md
  POWER_STRIP_VARIATIONS.md
public/
  ogp.jpg               # 16:9 SNS share banner image
```

---

## Common Commands
```powershell
npm run dev            # Start Vite dev server
npm test               # Run Vitest unit tests (src/core/*.test.ts)
npm run build          # Type-check (tsc) and build production bundle
npm run verify-stages  # Verify all 5 stages (solution counts, rates, special achievements)
npm run sweep-stage -- --stage stage-2 --set top-ac-gap=0.78,0.86 --target-rate 10 --sort
npm run sweep-stage -- --spec ./path/to/sweep.mjs --target-rate 15 --sort
```

---

## Important Conventions & Gotchas
1. **Pure Core Logic:** Keep `src/core/` free of Three.js / DOM dependencies so `vitest` and `scripts/verify-stages.mjs` run fast in Node.
2. **Excluded Mechanics (Intentional):**
   * **NO wattage (`requiredWatts` / `maxWatts` / `underpowered`)** — completely removed by design.
   * No 45° plugs, no polarized 2-pin plugs, no flexible cable bending, no non-AC conversion adapters (e.g. USB-A↔C).
3. **Adding a New Special Achievement:**
   * Register it in `SPECIAL_ACHIEVEMENTS` in `src/core/achievements.ts`.
   * It automatically wires into: runtime clear evaluation, result screen shimmer chips, Stats modal (`???` when count is 0), `npm run verify-stages`, and `npm run sweep-stage`.
   * Mark play-skill achievements (not determined by final geometry) with `skillBased: true`.
4. **3D Coordinates & Screen Layout:**
   * Default camera looks from `+X` toward `-X`. On screen: **Left = `+Z`**, **Right = `-Z`**, **Top = `-X`**.
   * Standard stage layout (Stages 3–6): Adapters/Chargers on Left (`+Z`), Power Strip at Center (`Z = 0`), Required Devices on Right (`-Z`) so cables trail cleanly into open space.
   * Leave generous clearance between any side-facing socket (`normal.z < -0.5`) and resting desk objects.
5. **Snapping & Multi-Story Towers:**
   * `StageScene.findNearestDropTarget()` uses **camera-projected screen-space pixel distance** (NOT XZ distance) so 1st-floor and 2nd-floor ports on stacked triple taps never steal snaps from each other.
   * `finishDrag()` intentionally ignores re-drops onto the exact same socket/port (no move/combo increment).
6. **Hosted Plug Visual Offset:**
   * In `StageScene.syncAdapter()` / `syncDevice()`, compute misalignment against the child's **own** host port orientation (`isOrientationAcceptedByAdapterPort`), NOT propagated `evaluation.status === 'wrong_orientation'`, so seated USB cables stay pushed in when the parent charger is upside down.
7. **2-Pin vs 3-Pin Outlet Geometry:**
   * Grounded 3-pin sockets (`supports3Pin !== false`) use NEMA 5-15R **D-shaped ground holes** (rounded arch facing the two vertical slots) with slots at `z = -0.06`.
   * 2-pin-only sockets (`supports3Pin === false`) center the two blade slots at `z = 0`.
8. **White Part Highlights:**
   * Include any AC port `plateMat` in `bodyMaterials` inside `plugBuilder.ts` so hover/select/conflict glow isn't covered by faceplates. Light/white parts use deeper cyan-blue emissive (`0x0284c7`) for contrast.
9. **Mobile & iPad Safari Performance / Rendering:**
   * Keep `renderer.setSize(w, h, false)` + `ResizeObserver` + `visualViewport` guards intact.
   * Avoid heavy 3D environment props; use tiny procedural `CanvasTexture`s (`surfaceTheme`) in `powerStripBuilder.ts`.
   * Use `M PLUS Rounded 1c` (`>= 15px` where practical), `touch-action: manipulation`, and avoid `backdrop-filter` directly over WebGL.
10. **Stage Title Format & Tests:**
    * `getStageDisplayTitle()` strips leading `STAGE N:` automatically.
    * Updating Stage 1's JP/EN title requires updating the assertion in `src/core/i18n.test.ts`.
11. **Git / Branching Hygiene:**
    * Windows LF/CRLF is normalized by `.gitattributes` (`* text=auto eol=lf`).
    * After changing `src/core/`, stages, or achievements, run `npm test`, `npm run build`, and `npm run verify-stages`.
    * `main` is branch-protected — always create feature branches from `origin/main` and open PRs (never push directly to `main`).
12. **PR Workflow & Review Loop Tips:**
    * Write PR titles and bodies in **English** to avoid Windows PowerShell 5.1 encoding/mojibake issues; when using `gh api`, pass a UTF-8 JSON file with `--input`.
    * Keep `gh pr ...` / `gh api ...` commands standalone (avoid chaining with `;`) so prefix-based command allow rules match cleanly.
    * After opening a PR, spawn one dedicated `Gemini Helium (Medium)` subagent per PR with an isolated worktree (`Workspace: "share"` or `git worktree`). Have it loop: check `reviewThreads` → fix valid issues → `npm test` & `npm run build` → commit/push → reply to each thread with the commit SHA → `resolveReviewThread` → `gh event listen --resource <PR_URL> --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1 --timeout 30m` until merged, closed, or approved with zero open issues.
    * Always use the `tokoro10g` GitHub CLI account.
    * For 3D visual/geometry tweaks, confirm locally in `?gallery=1` (or dev server) before pushing so Copilot review isn't triggered prematurely on WIP visuals.
13. **Proactive Review Checklist (Lessons Learned):**
    * **i18n & Dead Literals:** Put all user-facing UI strings in `src/core/i18n.ts` (`UIStrings`) — avoid inline `lang === 'ja' ? ... : ...` ternaries in UI/scene modules. Use typed `issueCode` and explicit ID checks (`isSwitchObstacleId()`) instead of substring matching (`includes('switch')`) or unreachable fallback `reason` strings. Keep `src/core/parts.ts` as the single source of truth for part catalog names.
    * **3D Mesh & Cable Continuity:** Keep 3P ground-pin enclosures/ridges concentric with the actual pin & D-hole (`z = 0.21`), orient cable cylinders along each box's dominant axis, and match curved neck radius/cross-section/material with `buildStraightFadingCable()` (use `CubicBezierCurve3` for exact C1-continuous end tangents).
    * **Generator Versioning & Determinism:** Never mutate existing `GENERATOR_PROFILES` (`v1` / `v2`) RNG prefixes, `fallbackRngPrefix`, or RNG call order — add a new version key (e.g. `'v3'`) when changing part pools or layout rules, and keep profiles deep-frozen.
    * **Accessibility & Contrast:** Verify contrast on both light card surfaces and dark title-screen backgrounds (e.g. custom scrollbars, highlights, badges).
    * **CI Test Speed:** GitHub Actions 2-vCPU runners are 3–5× slower than local dev machines — avoid exceeding Vitest's default 5s timeout on exhaustive-solver tests (keep fixtures small or set an explicit timeout).
    * **Dead Export Hygiene:** Before deleting exports flagged by `knip`, always check `scripts/*.mjs` as well as `src/`.

---

## Attribution / Derivatives
If you create a derivative work, fork, or adaptation based on this repository, please include clear credit to the original author (**© 2026 Tokoro**) and a link back to the original repository: https://github.com/tokoro10g/plug-em-all
