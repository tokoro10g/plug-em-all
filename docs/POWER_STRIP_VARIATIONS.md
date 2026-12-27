# Power Strip Variations: Research Notes for Stage Design

Structural variations found in real power strips and office taps, viewed as sources of 3D puzzle gimmicks and constraints.

> **Status:** this is a brainstorming record, not a specification. Some ideas are already implemented, and some (wattage limits, USB PD budgets, polarized plugs, 45° plugs) are now deliberately excluded. [`GDD.md`](GDD.md) is authoritative.

---

## 1. Socket Direction and Pitch

| Variation | Real examples | Puzzle idea |
| :--- | :--- | :--- |
| **Mixed 0° / 90° sockets** | Office taps with both lengthwise and crosswise top sockets (e.g. Sanwa Supply), including 3-pin ones | Choose whether a 3-pin plug (fixed direction) or a large adapter goes in a 0° or 90° socket. The same plug protrudes differently per socket. |
| **Wide pitch at the end** | One or two end sockets spaced wider (e.g. Elecom `ECT-1625`) | Put the big adapter in the wide slot; wasting that slot can make the stage unsolvable. |
| **Rotating / swivel sockets** | Sockets that turn 90°–180° (e.g. Sanwa Supply `700-TAP049`, Pivot Power) | Rotate the **socket** instead of the plug. Pairs well with plugs that cannot be rotated, such as 3-pin. |
| **45° angled sockets** | Office taps with slanted sockets | Pack L-shaped plugs and wide adapters diagonally (advanced). |
| **Two parallel rows** | Wide bodies with 3×2 or 4×2 sockets | Front-to-back (Z) interference matters too. |

---

## 2. Multi-Face and 3D Structures

| Variation | Real examples | Puzzle idea |
| :--- | :--- | :--- |
| **Top + side faces** | Slim or 10-outlet taps (e.g. Elecom) | **Makes the most of 3D.** Side-mounted adapters stick out sideways, hit the desk, or cross over top plugs. |
| **Cube tap** | AC on 3–4 faces, USB-A / USB-C PD on the front (e.g. CIO Polaris CUBE, Anker Cube) | Orbit the camera to assign faces. The bottom is unusable and large adapters scrape the desk. |
| **Tower tap** | Sockets on four sides at 2–3 levels (e.g. Sanwa Supply, Elecom) | A big adapter on an upper level blocks the one below; lower levels hit the desk. |
| **Individual switches** | A rocker switch beside each socket | Switches act as colliders that block wide adapters. |
| **Splitters / 3P-to-2P adapters** | T and corner taps; black D-shaped converters with a green/yellow ground wire and U terminal | Lets a 3-pin plug use a 2-pin strip, in exchange for **more height, 180° flipping and a ground wire**. |

---

## 3. Pins and Electrical Constraints

| Variation | Real-world behavior | Puzzle idea |
| :--- | :--- | :--- |
| **2-pin-only vs grounded sockets** | Only some sockets have a ground hole, or none | Limits where 3-pin plugs can go without a converter. |
| **USB-A (one way) vs USB-C (reversible)** | USB-A has a right side up; USB-C is reversible and supports PD 20–65W | USB-A needs flipping and is weaker (12W); USB-C is easy and strong but has few ports. |
| **Reduced USB-C PD output when shared** | 65W alone, split such as 45W + 20W with two ports | "The laptop works alone on USB-C, but not once the phone joins." *(Excluded: wattage.)* |
| **1500W total limit** | Japanese power strips are rated for 1500W | Decide where to place high-power appliances so the breaker does not trip. *(Excluded: wattage.)* |
| **Twist-to-lock sockets** | Insert, then twist right to lock | A "plug, turn, lock" action (check the effect on speedrun tempo). |

---

## 4. Plugs and Converters

| Variation | Real examples | Puzzle idea |
| :--- | :--- | :--- |
| **45° ultra-flat 3-pin plug** | Common on US strips and appliance cords (NEMA 5-15P 45° angle flat plug) | 1. **Very low profile:** clears walls on side sockets and slides under tall overhangs.<br>2. **Fixed direction with a 45° cord exit:** avoids the socket directly below but can hit diagonal neighbors or switches. |
| **2P-3P converter with ground wire** | Black D-shaped converter with a striped ground wire and U terminal | Rescue item: adds one level of height and allows 180° flipping, but changes high-level clearance and wire routing. |
| **Polarized 2-pin plug** | One wider neutral blade (North American NEMA 1-15P) | Unlike Japanese 2-pin plugs, it **only fits one way**. *(Excluded.)* |
| **L-shaped / swivel 2-pin plug** | Thin plugs that fold sideways at the blade base | Does not stick up, but the cord base sticks out sideways. |

---

## 5. Early Stage Roadmap Proposal (Superseded)
Kept for reference; see the stage table in [`GDD.md`](GDD.md) for what was built.

* **Stage 1:** basic inline strip (4× grounded AC at 0°, 2× USB-A, main switch)
* **Stage 2 (mixed directions):** top sockets mixed 0°/90°, mixed 2-pin and grounded sockets, USB-C introduced
* **Stage 3 (top + side):** two faces; solve desk clearance and crossings with top plugs
* **Stage 4 (output and switches):** wide-pitch tap with individual switches; USB-C PD vs USB-A triage
* **Stage 5 (octopus wiring):** rotating sockets or splitters (T, 3P converter) to free up space
* **Stage 6 (finale):** cube, tower or two-row 10-outlet tap combining all constraints

---

## 6. Core Logic Extension Ideas (`src/core/types.ts`)

Most of the strips above can reuse the same collision engine through `SocketDefinition`. `normal`, `baseRotation` and `supports3Pin` now exist; `rotatable` is still only an idea.

```ts
export interface SocketDefinition {
  // existing: id, label, type, x, y, z
  /** Insertion normal (top: {0,1,0}; sides: {0,0,1}, {0,0,-1}, etc.) */
  normal?: Vec3;
  /** Base angle of the socket (0 = 0°, 1 = 90°, for mixed taps) */
  baseRotation?: RotationStep;
  /** Whether a grounded 3-pin plug fits (false = 2-pin only) */
  supports3Pin?: boolean;
  /** Idea: whether the player can rotate the socket itself */
  rotatable?: boolean;
}
```

---

## 7. More Ideas (2026-12-25)

| Idea | Structure | Puzzle and implementation notes |
| :--- | :--- | :--- |
| **Cross / grid sockets** | Like Sanwa Supply taps that accept plugs vertically, horizontally or straddling two slots | Four directions, plus "straddling is what makes it all fit". Could use `acceptedOrientations` and exclusive groups of virtual in-between slots. |
| **Jointed, bendable tap** | One block per socket, linked by hinges into L, U or zigzag shapes | **Bend the strip itself** to avoid collisions. To limit solver load, use a few joints in 90° steps. |
| **Stepped or sculpted tap** | Sockets at different heights (`Y`) | Plugs on high steps can cross over low ones, and step walls get in the way. Buildable with `SocketDefinition.y` and multiple strip body boxes. |
| **Pre-installed, locked items** | Plugs or adapters already in sockets at the start | Distorts the usable space. Add something like `initialSocketId` + `locked: true`, block dragging and rotating, and treat it as a fixed obstacle in the solver. |
