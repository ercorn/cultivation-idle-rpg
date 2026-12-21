# Research Track 4: Unstoppable Live-Tick Grid RPGs & Tactile Feel

> **Target codebase:** `cultivation-idle-rpg` (`src/ui/canvas/GridCanvas.tsx`, live-tick simulation)

---

## 1. Executive Summary & Recommended Tick Cadence

`cultivation-idle-rpg` models an unstoppable discrete grid world rendered in `src/ui/canvas/GridCanvas.tsx` (`17×13`, `36px` tiles) with quadratic trauma shake and floating popups. It needs **explicit tick-phase interpolation**, a **multi-step pathfinding/action buffer**, **attack lunges**, **procedural Web Audio foley**, and **non-blocking combat/dialogue UX** built for a clock that never pauses.

### Recommended Base Cadence: `1000–1200 ms` (Default `1000 ms` / 1.0 Hz)
- **`300–500 ms`** (*NecroDancer*): Too twitchy; punishes reading and causes mobile mis-taps.
- **`600 ms`** (*OSRS*): Great for desktop hotkeys, stressful for inline novel dialogue on mobile.
- **`1000–1200 ms` (Recommended):** Matches *Tibia*'s 1s base rhythm while doubling OSRS's breathing room so players can read a chronicle card, aim a skill, or retreat comfortably.
- **`1800–2500 ms`:** Feels sluggish across a `17×13` viewport unless fast-travel steps are active.

Show the beat subtly via a diegetic **beat ring / progress arc** around the player's orbiting Qi mote or selected tile edge so players feel when their buffered input will fire.

---

## 2. Comparative Lessons from Live-Tick Grid RPGs
- **Old School RuneScape (600ms tick):** Strict phase order (`Inputs → Timers → Movement → Combat → Environment`); zero-tick toggles (stance/guard/elixir) don't consume the primary action; **True Tile** indicator removes visual/logical desync. (https://osrs-docs.com/docs/mechanics/queues/)
- **Tibia (50ms quant / 1000ms action exhaust):** Forgiving ~200ms pre-fire input buffer eliminates dropped clicks; `√2` diagonal step friction. (https://tibia.fandom.com/wiki/Speed)
- **Crypt of the NecroDancer:** Missing a beat never locks controls — registers a *Wait/Meditate* turn instead.
- **Caves of Qud:** Long auto-walk queues **immediately abort** on new hostile in alert range or HP drop.
- **Glenn Fiedler (*Fix Your Timestep!*):** Fixed-step accumulator (`frameTime <= 0.25`) + decoupled `prev → curr` render interpolation. (https://gafferongames.com/post/fix_your_timestep/)
- **Squirrel Eiserloh (GDC 2016):** Trauma² camera shake driven by continuous noise, never single high-freq sine buzz. (https://www.gdcvault.com/play/1023557/Math-for-Game-Programmers-Juicing)

---

## 3. Next-Beat Input Buffer & Priority Resolution

```ts
export type ArmedSlot =
  | { kind: 'ability'; abilityId: string; targetWx: number; targetWy: number; isV3: boolean }
  | { kind: 'interact'; targetWx: number; targetWy: number; npcId?: string }
  | null;

export interface InputBufferState {
  zeroTickToggles: ZeroTickCommand[];
  nextAction: PlayerTurnAction | null;
  moveQueue: Array<{ wx: number; wy: number }>;
  armedSlot: ArmedSlot;
  lastBufferedAt: number;
  cancelRequested: boolean;
}
```

**Strict per-tick resolution order:**
1. **Interrupt & Cancel:** Handle `cancelRequested` or threat auto-stop (new hostile within `ALERT_RADIUS = 5`, HP < 30%, or hazard surface) by clearing `moveQueue`.
2. **Zero-Tick Toggles:** Drain stance/guard/quick-elixir toggles before damage resolves.
3. **Primary Player Action (first match wins):**
   - `nextAction` (latest explicit tap/key overrides `moveQueue`).
   - `armedSlot` (execute if in range, else step toward target).
   - `moveQueue.shift()` (auto-target melee if stepping onto hostile; recompute once if blocked).
   - Idle `{ type: 'WAIT' }` (passive recovery / meditation trickle).
4. **AI & Surface Phase:** Two-pass energy scheduler, surfaces, damage, and `prev → curr` snapshot for 60fps renderer.

**Pre-tick confirmation:** Draw a hollow brass target chevron / dotted path preview in `< 16 ms` as soon as an input is buffered.

---

## 4. 60fps Interpolation & Animation Math
- **Stride curve (complete movement in first ~24% of the beat, then breathe):**
  $$u = \text{clamp}\!\left(\frac{\text{tickElapsed}}{\text{stepDuration}}, 0, 1\right), \quad e_{\text{out}}(u) = 1 - (1 - u)^3$$
  Snap immediately if `|curr - prev| > 2` (teleport / plane shift).
- **Attack lunge (`~200 ms`):** `offset = facing * (TILE_PX * 0.36) * sin(π * s)` + brief squash/stretch (`1.18, 0.84`) + `80 ms` white hit flash.
- **Blocked bump (`~120 ms`):** `0.16 * TILE_PX * sin(π * s)`.
- **Trauma shake:** Continuous layered noise + subtle roll (`0.012 rad`) on major hits/breakthroughs; applied strictly *after* hit-test coords; respects `reducedMotion`.

---

## 5. Layered Feedback Tier Table (Visual + Shake + Web Audio)

Web Audio buses: `Master ← MusicDuck ← Music`, `SFX`, `Ambience`, `UI` (squared sliders, `<= -1 dBTP` peak, `±1 st` pitch randomization, unlock on first gesture).

| Tier | Events | Visual / Motion | Trauma | Hit-Stop (Visual Only) | Procedural Web Audio |
|---|---|---|---|---|---|
| **0. Ambient** | Beat tick, wind/water | Orbiting mote pulse | `0.00` | `0 ms` | Soft muted jade/woodblock tick (`-26 dB`) |
| **1. Minor** | Footstep, buffer, hover | `easeOut` step, corner bracket pop | `0.00–0.05` | `0 ms` | Band-passed noise puff (`40–65 ms`, `±1 st`) |
| **2. Combat** | Strike, enemy hit, bump | Lunge, `80 ms` white flash, `-dmg` popup | `+0.22` | `30–45 ms` | Triangle thump (`160→55 Hz`) + transient crack |
| **3. Heavy/Crit** | V3 ability, reaction, kill | Slash arc, 8–14 sparks, squash/stretch | `+0.48` | `60–80 ms` | Sub drop (`110→38 Hz`) + metallic ring + `-3 dB` duck |
| **4. Discovery** | Vein, relic, NPC meet | Golden pulse, sparkle motes, toast | `+0.10` | `0 ms` | Pentatonic two-note jade/guqin pluck |
| **5. Breakthrough** | Realm up, plane shift | Shockwave ring, golden vignette | `+0.65` | `100 ms` | Pentatonic chord + temple bell FM transient |

*Visual hit-stop never pauses the simulation clock or swallows inputs.*

---

## 6. Mobile & Desktop Ergonomics (Non-Pausing World)
- **Click-to-pathfind + auto-target melee** on any visible tile, with dotted jade path preview.
- **Quick-cancel:** `Esc`, `Space`, tapping self, or bottom-right Stop/Wait button.
- **Non-blocking inline dialogue cards:** Anchored outside the central `5×5` danger zone; if hit or hostile enters melee range (`<= 1`), pulse border crimson with a `⚔ Back` chip rather than hiding the board.
- **Thumb reach:** Primary controls in bottom 20% safe zone (`min-height: 44 px`).
- **Threat telegraphs:** Optional True Tile outline + pulsing crimson ground tile during final `500 ms` before enemy strikes + hazard perimeter warning on `moveQueue`.

---

## 7. Prioritized Rollout
1. **P0:** Tick-phase `alpha` ease-out + snap guard + `InputBufferState` + BFS click-to-pathfind + auto-target melee.
2. **P1:** `facing`, attack lunge, blocked bump, hit flash, dotted path preview, crimson ground telegraphs.
3. **P2:** Procedural Web Audio synth buses + 5-tier feedback bundles + smooth seeded trauma shake + `reducedMotion`.
4. **P3:** Beat-phase Qi mote ring + Qud-style threat auto-interrupt + non-blocking inline dialogue cards.
