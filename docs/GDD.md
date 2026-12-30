# Game Design Document: Plug 'Em All! (全部挿したい！)

## 1. Overview
* **Title:** Plug 'Em All! (Japanese title: 全部挿したい！, "I want to plug in everything!")
* **Genre:** 3D spatial-optimization and time-attack puzzle
* **Concept:** Turn an everyday annoyance ("there are enough ports, but the huge AC adapters and cables block each other") into a 3D puzzle with speedrunning.
* **Platform:** Web browser (desktop, phone, iPad), playable in one tap from a social media link
* **Languages:** Japanese and English (switchable on the title screen)
* **Audience:** Casual puzzle players, people who enjoy relatable everyday humor, speedrun and optimization fans
* **Scope:** 5 main stages plus daily and random stages; one play takes seconds to minutes

---

## 2. Differentiators
Compared with similar games (flat 2D, untimed, slow-paced):
1. **Real 3D interference and connector rules:** width, depth and height, cable exit direction, clipping into the desk or strip, the fixed direction of 3-pin plugs and the two sides of USB-A.
2. **More than one solution:** USB cables can be pulled out of chargers and moved elsewhere, and converters and taps can be daisy-chained.
3. **Time attack and sharing:** millisecond timing, plus one-tap sharing of the crammed final board.

---

## 3. Art Direction
Responsiveness (especially 60fps on phones and iPad Safari) and readability come first.
* **Color and material:** mostly black and white plugs, adapters and cables, like real power accessories. Generated stages add occasional accent cable finishes (orange, silver braided).
* **Shading:** light flat style; outline and glow only for hover, selection and conflicts. Cables are opaque near the plug and fade out toward the end; the whole drawn length collides.
* **Camera:** angled top-down view, rotatable by dragging, with zoom. Each stage with an intro line first focuses on its gimmick. On clear, the camera moves to a fixed showcase angle for the screenshot.
* **Layout:** from portrait phone to square desktop; minimal text, maximum 3D play area.

---

## 4. Core Loop and Rules

### Controls
* **Drag and drop:** move plugs and adapters; they snap to nearby sockets or adapter ports. USB connectors can be dragged out of a charger and into another port.
* **Desk arrangement:** loose parts and their connected assemblies can be dragged within a stage-sized desk area, including while held. They move to a clear position when they overlap other objects or the strip, and an assembly can be turned to keep it above the desk. If no clear position fits inside the area, it expands as needed for both manual and automatic placement. These adjustments do not change the puzzle's connected orientations or move count.
* **Tap:** rotate a plugged item by 90° around the socket axis. Only physically valid directions seat.
* **Reset:** return the board to its initial state while the timer, move count and other run statistics continue.
* **Hint:** highlights a next piece and its destination port in green, with a ghost showing its solution orientation until the piece is positioned and rotated correctly, or highlights a plugged piece to move if the current layout cannot be completed. The worker preserves plugged connections and rotations, and stops after 10 seconds. Completed searches are counted in lifetime stats and prevent the No Hints achievement for that run, including after a reset; rank, best time and other achievements are unchanged.

### Win Condition
* **Every device** must be validly powered: correct pin orientation, and no collisions among plugs, adapters, cables, the strip, switches or the desk.
* The timer (started after the 3-2-1-GO countdown) stops at that moment and fixes the time, rank, move count and achievements.

---

## 5. Puzzle System: Physical Interference and Connector Shapes

There is **no power management** (wattage, USB PD budgets). The only question is whether it plugs in or collides.

### Constraints
* **Connectors:**
  * 2-pin AC: 180° symmetric; fits 2-pin and grounded sockets
  * Grounded 3-pin AC: one direction only; grounded sockets only
  * USB-A: only fits the right way up
  * USB-C: used in random and daily stages
* **Collision (3D AABB):** adapter bodies, each cable including its faded tail, the power switch, the strip body and cord, and the desk surface.
* **Plug shapes:** straight, bulky wall-wart (side or top cable exit, normal or cross-wise blades), side-exit and rigid L-shaped. Side-exit and L-shaped connectors appear only in daily and `v3` random stages (not main stages).
* **Reusable adapters:** 1- and 2-port USB chargers (several body shapes), 2P-3P converter, 3-way taps and rigid extensions. Adapters can be chained.

### Deliberately Excluded
* Wattage and total output limits
* Polarized 2-pin plugs
* 45° plugs
* Bending flexible cables
* Non-AC conversion adapters (such as USB-A to USB-C)

---

## 6. Game Modes

### Main Stages
Defined in `src/core/stages.ts`. Stages are unlocked in order. Stage 5 has the internal ID `stage-6` (there is no `stage-5`), kept so that saves and camera presets still work.

| Stage | Title (EN / JA) | Strip | Adapters | Devices | Lesson | S / A / B (s) | Par moves |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Hello, Outlet! / はじまりのタップ | 4× grounded AC, 2× USB-A, switch | 2× 1-port USB charger | 5 | Rotating, collisions, pulling and flipping USB. The tutorial runs on this stage. | 9 / 15 / 36 | 7 |
| 2 | Wait, There's More! / サイドストーリー | 3× top grounded AC, 2× side 2-pin AC, 1× USB-A | 2-port USB charger | 6 | Using top and side faces together | 10 / 19 / 49 | 6 |
| 3 | Choose Your Fighter / キミに決めた！ | 3× top grounded AC, 1× side 2-pin AC | 5 differently shaped USB chargers | 5 | Picking the chargers that fit | 18 / 32 / 78 | 7 |
| 4 | Stay Grounded / アースってどこ？ | 2 rows of 3× 2-pin AC, mixed 0°/90° | 2P-3P converter, 2-port USB charger | 7 | Not blocking the facing row; using the converter | 33 / 54 / 122 | 8 |
| 5 | It's fine / どうしてこうなった | 1× top and 1× side 2-pin AC | 2× 3-way tap, 2P-3P converter, slim 2-port USB charger | 7 | Stacking splitters to power everything | 56 / 87 / 181 | 12 |

Times slower than the B threshold earn rank C. The cutoffs come from separate quadratic fits, rounded up to whole seconds: S = 3.642857x² − 10.157143x + 15.3, A = 4.821429x² − 11.078571x + 21, B = 7.553571x² − 9.096429x + 36.9. For main stages, x is the displayed stage number; for daily and random boards, it is the displayed difficulty stars, and each challenge cutoff is 1.5× the fitted value, rounded up again to whole seconds. The game applies these cutoffs to existing daily snapshots and random links without changing their boards. Saved best times are re-ranked at startup when their difficulty is available; legacy v1 random records are re-ranked when their original link is opened.

The S, A and B time limits appear during the stage intro and countdown.

The stage-select screen always shows both Stages and Challenges tabs. It opens on the main stages until all are cleared, including in development. Afterwards it opens on Challenges, containing Daily and Random.

### Daily Challenge (`#d=YYYY-MM-DD`)
* Unlocked after clearing all main stages.
* Before unlocking, available daily entries look locked but remain clickable. Selecting one opens the existing gate recommending the tutorial or all main stages, with an option to play anyway. Choosing the main stages returns to the Stages tab.
* One board per date, generated and solver-verified in advance (stored on the `daily-data` branch), so everyone plays the same one.
* The stage-select screen initially lists today (local time) and the previous four days, with arrows to browse older available challenges one at a time. Shared links also accept tomorrow and older dates, so posts made at midnight JST open in earlier time zones.
* A scheduled post announces each day's board with a screenshot and difficulty.

### Random Stage (`#r=v<N>-<code>-<seed>`)
* Available from the Challenges tab after clearing all main stages; shared links remain playable via the new-player gate.
* Generated in the browser from a seed; the link reproduces the same board.
* Generator versions are frozen (currently up to `v3`) so old links keep working.

### Shared Links for New Players
The hint button (explained in the tutorial) sits in the bottom-right column, below Reset.

Players who have not unlocked the Daily Challenge first see a gate offering the tutorial, the main stages, or playing the shared board anyway.

### Generated Board Layouts
**Daily boards** combine a parameterized strip family with a theme that changes every day.

| Strip family | Varies |
| :--- | :--- |
| Inline | 2–6 sockets, pitch, rotation, switch position, USB ports |
| Double row | 2–3 columns, spacing, stagger |
| Cube | Size and which side faces have sockets |
| Wing | 1–3 top sockets and side sockets |
| Tower | Size and 2–3 side levels |

| Theme | Parts |
| :--- | :--- |
| `brick-wall` | 3–4 bulky adapters |
| `usb-flood` | Mostly USB cables |
| `octopus` | Tiny strip expanded with splitters |
| `monochrome` | Everything in one tone |
| `one-giant` | One oversized brick among small plugs |
| `grounded` | Several 3-pin plugs and converters |
| `bare-strip` | No adapters at all |
| `bent-cords` | L-shaped and side-exit connectors |

Difficulty is intentionally uneven from day to day.

**Random boards** use these archetypes, each with a "mood" (balanced, brick-heavy, USB party, plug crowd) and possibly a spare decoy adapter.

| Archetype | Layout |
| :--- | :--- |
| `wide-end` | Inline strip split by a central switch, with a wide-pitch end |
| `mixed-rot-4` | 4 inline sockets alternating 0°/90° |
| `cube-compact` | Power cube using top and two side faces |
| `dual-side-wing` | Slim strip with top and both side faces |
| `twin-tower-3` | Vertical tower with two side levels and a top socket |

---

## 7. Scoring, Achievements and Sharing

### Result Screen
* Clear time (milliseconds) and rank (S / A / B / C), with personal best
* Move count (drags and rotations)
* Bonuses: 🔥 No Resets, 🔌 Direct USB ×N
* Special achievements (`SPECIAL_ACHIEVEMENTS`), shown as `???` in Stats until earned:
  * 🎨 Monochrome Faces: each strip face holds only light or only dark items
  * 🧩 Plugged 'Em All!: every strip socket and every port of the adapters in use is filled
  * ✨ Flawless!: cleared without any interference
* Progress, bests, stats and achievements are saved in local storage

### Difficulty Stars
Daily and random stages show 1–5 stars. They come from the exact solver solution rate (lower is harder) or, for quickly generated random stages, a Monte Carlo estimate.

| Stars | Exact solution rate |
| :--- | :--- |
| ★★★★★ | ≤ 2% |
| ★★★★ | ≤ 6% |
| ★★★ | ≤ 14% |
| ★★ | ≤ 30% |
| ★ | > 30% |

**Future improvement:** the solution rate is only a rough proxy for how hard a board feels.
* With spare sockets, players have many ways out, so boards are often rated harder than they play.
* When there are few solutions, it can be easy to see what does not fit, so the placement is predictable.

A better rating would account for both, for example by measuring how often sensible-looking moves lead to a dead end.

### Sharing
* Result card PNG (1200×630) with the board screenshot
* The result screen shows a 16:9 board capture and an eye control for inspecting the board.
* A share modal offers X, Bluesky, Threads, LINE, clipboard, screenshot sharing and image saving; Web Share API on mobile
* OGP banner for link previews

---

## 8. Verification and Development Tools
* `npm test`: automated tests
* `npm run verify-stages`: exhaustive solution search for all main stages, plus special achievement reachability
* `npm run sweep-stage`: parameter sweeps over dimensions, socket spacing and custom variants; aim for a solution rate that is hard but reasonable (the default target is at most 10%)
* `npm run generate-daily`: pre-generates daily challenges
* `?gallery=1` and `?mega` (dev server only): parts gallery and large-assembly sandbox
