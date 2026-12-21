# v4 Slice A — Live Heartbeat, Tactile Feel & Progressive Mortal HUD Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform the game from a manual `End Turn` debug panel into an unstoppable `1000 ms` live-heartbeat open-world grid RPG with smooth 60fps stride interpolation, buffered BFS click-to-pathfind controls, Two-Tier Defeat, Web Audio foley, and a clean *Proto23*/*Theory of Magic* Beat 1 Pure Mortal HUD.

**Architecture:** All new state is strictly additive on `WorldState` (`version === 2`), keeping `createInitialWorldState()`, `stepTurn()`, and `stepWorldOffline()` intact so all 133 existing tests stay green. New live gameplay runs through `createV4InitialWorldState()` and `stepLiveBeat()` (reusing extracted `turnEconomy`-agnostic combat helpers from `turn.ts`), driven by a `ready`-gated fixed-step loop and `20 s` throttled IndexedDB saves in `useWorldEngine.ts`.

**Tech Stack:** TypeScript (strict), React 19, HTML5 Canvas 2D + Three.js (`GridCanvas3D`), Web Audio API (zero dependencies), Vitest + Testing Library, Vite.

**Spec:** [docs/superpowers/specs/2026-12-21-v4-live-world-rpg-overhaul-design.md](../specs/2026-12-21-v4-live-world-rpg-overhaul-design.md)

## Global Constraints

- Pure deterministic `src/sim/`: zero `Math.random()`, zero `Date.now()`, zero DOM/React imports.
- Never call `stepLiveBeat` or IndexedDB saves inside React `setState` updaters.
- Keep `WorldState.version === 2` with additive optional fields defaulted in `src/sim/v2/migrate.ts`.
- Keep all 133 existing v2/v3 tests green; zero `.lore-local/` files or copyrighted prose/names tracked.
- `TICK_MS = 1000` (`1.0 Hz`); `1 live beat = 15 worldMinutes`; hunger drain `0.08` per beat.
- `ZeroTickCommand` hard cap: max 1 `QUICK_EAT` per beat; `stepLiveBeat` MUST ignore `InputBufferState.lastBufferedAt`.
- `synthAudio.ts` MUST guard `typeof AudioContext !== 'undefined'` (safe no-op in jsdom/Vitest).

## Review Focus

1. **Reincarnation clock integrity:** Reincarnating after aging resets `ageYears` to `16` (`startingAgeYears = 16`, `birthWorldMinutes = worldMinutes`) without rewinding `worldMinutes` or tripping `ageYears <= lifespanYears + 1e-6`.
2. **Legacy save age preservation:** Migrating a pre-v4 save with `ageYears: 42` and no `birthWorldMinutes` preserves `42` (does NOT reset to `16`).
3. **Async boot race & save storm:** Live `requestAnimationFrame` loop does NOT fire before `ready === true` (never overwrites an existing IndexedDB save with a fresh world); IndexedDB flushes at most once per `20 s` during idle play plus on `visibilitychange`/`beforeunload`.
4. **Beat 1 zero-spoiler & zero-soft-lock:** Fresh v4 world has zero hostiles within `dist <= 10`, mundane `wild_fruit: 2` edible from Beat 1 `Bag`, guaranteed walkable anomaly `3–5` tiles away discoverable via radius-1 `OBSERVE_TILE`, and zero leaked `Qi`, `P0–P4`, `[v3]`, `Power Rank`, `Comp/Inst`, or raw coords in the DOM.
5. **Input buffer determinism & auto-stop:** Identical `worldState` + `InputBufferState` differing only in `lastBufferedAt` produce byte-identical outputs; `moveQueue` clears immediately when a hostile enters `ALERT_RADIUS = 5`, HP `< 30%`, or a hazard tile lies ahead.

---

### Task 1: Canonical Time Scale, `DiscoveryFlagId` & Additive `WorldState` Schema

**Files:**
- Create: `src/sim/v2/discovery.ts`
- Modify: `src/sim/v2/state.ts`
- Modify: `src/sim/v2/invariants.ts`
- Modify: `src/sim/v2/migrate.ts`
- Test: `tests/sim/v4/discoveryAndTime.test.ts`

**Interfaces:**
- Produces:
  - `DISCOVERY_FLAGS` (`24` constants from spec §3.1) and `type DiscoveryFlagId`
  - `hasFlag(world: WorldState, flag: DiscoveryFlagId): boolean`
  - `unlockFlag(world: WorldState, flag: DiscoveryFlagId, summary: string): WorldState`
  - `computeAgeYears(world: WorldState): number`
  - Additive optional fields on `WorldState`: `worldMinutes?: number`, `worldBundleId?: string`, `discoveryFlags?: Partial<Record<DiscoveryFlagId, number>>`, `gravelyInjuredUntilMin?: number`, `seclusionStreak?: number`
  - Additive optional fields on `Cultivator`: `startingAgeYears?: number`, `birthWorldMinutes?: number`
  - Additive optional field on `ChronicleEntry`: `worldMinutes?: number`
  - `deriveVeteranDiscoveryFlags(world: WorldState): Partial<Record<DiscoveryFlagId, number>>`

- [ ] **Step 1: Write failing tests in `tests/sim/v4/discoveryAndTime.test.ts`**
  - Verify `unlockFlag` sets `discoveryFlags[flag] = world.worldMinutes ?? 0`, appends a single `ChronicleEntry`, and is idempotent.
  - Verify `computeAgeYears` returns `startingAgeYears + (worldMinutes - birthWorldMinutes) / 525_600` and preserves `ageYears: 42` after `migrateWorldState` on a legacy save missing `birthWorldMinutes`.
  - Verify veteran-save migration derives all flags listed in spec §3.1 (`realmIndex`, `activePaths`, `knownAbilities`, `bloodlineId`, `digestionProgress`, `protoSkills`, `activeArcs`, `notableNpcs`, `currentPlane`, `legacyArchive`).
  - Verify `validateWorldState` rejects negative `worldMinutes`, `birthWorldMinutes > worldMinutes`, or negative `seclusionStreak`.
- [ ] **Step 2: Run test to verify it fails** — `npx vitest run tests/sim/v4/discoveryAndTime.test.ts`
- [ ] **Step 3: Implement `src/sim/v2/discovery.ts` and additive fields/validation/migration in `state.ts`, `invariants.ts`, and `migrate.ts`**
- [ ] **Step 4: Run tests** — `npx vitest run tests/sim/v4/discoveryAndTime.test.ts && npm run typecheck`
- [ ] **Step 5: Commit** — `feat(sim): add canonical worldMinutes clock, DISCOVERY_FLAGS, and v4 additive migration`

---

### Task 2: Extract Combat Helpers, `WAIT` Action & `createV4InitialWorldState()`

**Files:**
- Modify: `src/sim/v2/turn.ts`
- Modify: `src/sim/v2/state.ts`
- Test: `tests/sim/v4/v4InitialWorld.test.ts`

**Interfaces:**
- Produces:
  - Exported `turnEconomy`-agnostic helpers from `src/sim/v2/turn.ts`: `computePlayerAtk(world)`, `computePlayerDef(world)`, `applyStrike(...)`
  - `{ type: 'WAIT' }` added to `PlayerTurnAction` and handled exhaustively in legacy `stepTurn()`
  - Widened `OBSERVE_TILE` scanning standing tile + 8 adjacent tiles (`Chebyshev dist <= 1`)
  - `createV4InitialWorldState(seed?: number, nowMs?: number): WorldState`
  - Proximity guard (`dist <= 1`) enforced inside `INTERACT_NPC` handler

- [ ] **Step 1: Write failing tests in `tests/sim/v4/v4InitialWorld.test.ts`**
  - Verify `createV4InitialWorldState()` starts with `ageYears: 16`, `startingAgeYears: 16`, `birthWorldMinutes: 0`, `worldMinutes: 0`, `discoveryFlags: { mortal_awareness: 0 }`, `wild_fruit: 2`, zero `spiritStones`, empty `activePaths`, zero hostiles within `dist <= 10`, and a walkable anomaly tile (`TerrainId.SpiritVein` or `TerrainId.Altar`) within `3–5` tiles.
  - Verify standing near the anomaly and dispatching `OBSERVE_TILE` unlocks `FIRST_ANOMALY_SEEN` + `QI_SENSED`.
  - Verify `INTERACT_NPC` rejects/no-ops when NPC distance `> 1` and succeeds at `dist <= 1`.
  - Verify `{ type: 'WAIT' }` compiles exhaustively in `stepTurn()`.
- [ ] **Step 2: Run test to verify it fails** — `npx vitest run tests/sim/v4/v4InitialWorld.test.ts`
- [ ] **Step 3: Implement helper extraction, `WAIT`, radius-1 `OBSERVE_TILE`, `INTERACT_NPC` proximity check, and `createV4InitialWorldState()`**
- [ ] **Step 4: Run full sim test suite** — `npm run test && npm run typecheck` (all 133 legacy tests + new tests pass)
- [ ] **Step 5: Commit** — `feat(sim): extract combat helpers, add WAIT and safe Beat 1 createV4InitialWorldState`

---

### Task 3: `stepLiveBeat`, `InputBufferState`, BFS Pathing & Two-Tier Defeat

**Files:**
- Create: `src/sim/v3/liveTick.ts`
- Test: `tests/sim/v4/liveTick.test.ts`

**Interfaces:**
- Consumes: `computePlayerAtk`, `computePlayerDef`, `applyStrike`, `unlockFlag`, `computeAgeYears`
- Produces:
  - `type ZeroTickCommand`, `type ArmedSlot`, `interface InputBufferState`
  - `computeBfsPath(world, startWx, startWy, goalWx, goalWy, maxSteps?): Array<{ wx: number; wy: number }>`
  - `stepLiveBeat(world: WorldState, buffer: InputBufferState): { world: WorldState; nextBuffer: InputBufferState; events: LiveBeatEvent[] }`
  - `type LiveBeatEvent` (typed visual/audio event stream: `step`, `hit`, `crit`, `blocked`, `discovery`, `grave_injury`, `reincarnate`, `threat_stop`)

- [ ] **Step 1: Write failing tests in `tests/sim/v4/liveTick.test.ts`**
  - Resolution order: `cancelRequested` clears `moveQueue`; `nextAction` overrides `moveQueue`; max `1` `QUICK_EAT` consumed per beat; missing input runs `{ type: 'WAIT' }`; `lastBufferedAt` does NOT affect output hash.
  - Auto-stop interrupts: `moveQueue` clears when a hostile enters `ALERT_RADIUS = 5`, player HP `< 30%`, or next tile is a hazard surface (`Fire`/`LightningField`).
  - Auto-target melee: stepping onto an adjacent hostile executes `basic_strike`.
  - Time & drain: `worldTick += 1`, `worldMinutes += 15`, `hunger` drains by `0.08` per beat; at `hunger === 0`, stamina regen drops to `3` and `-1 HP` exhaustion triggers every `8` beats.
  - Two-Tier Defeat: falling to `hp <= 0` while healthy retreats to shelter with `hp: 1` and `gravelyInjuredUntilMin = worldMinutes + 30 * 1440`; falling to `hp <= 0` while gravely injured triggers `reincarnateIntoNextLifetime()` resetting `birthWorldMinutes = worldMinutes` while keeping `worldMinutes` strictly monotonic.
  - Armed moving target: `ArmedSlot` tracks `targetEntityId` when present, falling back to `(targetWx, targetWy)`.
- [ ] **Step 2: Run test to verify it fails** — `npx vitest run tests/sim/v4/liveTick.test.ts`
- [ ] **Step 3: Implement `src/sim/v3/liveTick.ts`**
- [ ] **Step 4: Run tests** — `npx vitest run tests/sim/v4/liveTick.test.ts && npm run typecheck`
- [ ] **Step 5: Commit** — `feat(sim): add deterministic stepLiveBeat, InputBufferState, BFS pathing, and Two-Tier Defeat`

---

### Task 4: Zero-Dependency Web Audio Synth & `ready`-Gated Live Loop

**Files:**
- Create: `src/ui/audio/synthAudio.ts`
- Modify: `src/ui/useWorldEngine.ts`
- Modify: `src/storage/indexedDb.ts` (switch default new-world factory to `createV4InitialWorldState`)
- Test: `tests/ui/synthAudio.test.ts`

**Interfaces:**
- Produces:
  - `synthAudio`: `{ unlock(), playTier(tier: FeedbackTier), setVolume(bus, slider01), setMuted(muted) }` — guarded with `typeof AudioContext !== 'undefined'`
  - Updated `useWorldEngine()` exposing `inputBufferRef`, `queueMoveTo(wx, wy)`, `bufferAction(action)`, `bufferZeroTick(cmd)`, `cancelQueue()`, `beatProgress` (`0..1`), `speedMultiplier` (`0.5 | 1 | 2`), `setSpeedMultiplier`, `lastEvents`, `ready`

- [ ] **Step 1: Write failing test in `tests/ui/synthAudio.test.ts`** verifying `synthAudio` calls are safe no-ops in jsdom without `AudioContext`.
- [ ] **Step 2: Run test to verify it fails** — `npx vitest run tests/ui/synthAudio.test.ts`
- [ ] **Step 3: Implement `synthAudio.ts` and upgrade `useWorldEngine.ts` with `ready`-gated `requestAnimationFrame` accumulator (`TICK_MS = 1000 / speedMultiplier`), `20 s` throttled saves + immediate flush on `visibilitychange`/`beforeunload`/Breakthrough/Reset/Import**
- [ ] **Step 4: Run tests** — `npx vitest run tests/ui/synthAudio.test.ts && npm run typecheck`
- [ ] **Step 5: Commit** — `feat(ui): add jsdom-safe Web Audio synth and ready-gated live beat loop with throttled saves`

---

### Task 5: 60fps Stride Interpolation, Lunges, Path Preview & Threat Telegraphs

**Files:**
- Modify: `src/ui/canvas/GridCanvas.tsx`
- Modify: `src/ui/canvas/GridCanvas3D.tsx`
- Test: `tests/ui/v4CanvasInterpolation.test.ts`

**Interfaces:**
- Consumes: `beatProgress`, `moveQueue`, `armedSlot`, `lastEvents`
- Produces:
  - Shared pure math helpers (`easeOutCubic`, `lungeOffset`, `snapGuard`) exported cleanly for testability.
  - Click-to-pathfind on any visible tile, dotted jade `moveQueue` preview, `240 ms` cubic ease-out stride (`|Δ| > 2` snap guard), `sin(πs)` attack lunge (`200 ms`), blocked bump (`120 ms`), `80 ms` white hit-flash, pulsing crimson ground threat outline (`500 ms` pre-strike), diegetic beat progress arc around player, and `reducedMotion` flag.

- [ ] **Step 1: Write failing math tests in `tests/ui/v4CanvasInterpolation.test.ts`** for `easeOutCubic`, `lungeOffset`, and `snapGuard` (`|Δ| > 2` snaps immediately).
- [ ] **Step 2: Run test to verify it fails** — `npx vitest run tests/ui/v4CanvasInterpolation.test.ts`
- [ ] **Step 3: Add helpers and update `GridCanvas.tsx` (+ matching `reducedMotion`/interpolation support in `GridCanvas3D.tsx`)**
- [ ] **Step 4: Run tests** — `npx vitest run tests/ui/v4CanvasInterpolation.test.ts && npm run typecheck`
- [ ] **Step 5: Commit** — `feat(ui): add 60fps ease-out stride interpolation, lunges, path preview, and threat telegraphs`

---

### Task 6: Progressive Discovery Beat 1 HUD, Settings Modal & Final Slice A Verification

**Files:**
- Create: `src/ui/components/SettingsModal.tsx`
- Modify: `src/ui/components/StatusBar.tsx`
- Modify: `src/ui/components/ActionBar.tsx`
- Modify: `src/ui/components/InspectorPane.tsx`
- Modify: `src/ui/components/Drawers.tsx`
- Modify: `src/ui/App.tsx`
- Test: `tests/ui/v4ProgressiveHud.test.tsx`

**Interfaces:**
- Consumes: `hasFlag`, `DISCOVERY_FLAGS`, `computeAgeYears`, `useWorldEngine` live-beat controls
- Produces:
  - Clean Beat 1 Pure Mortal HUD strictly following the Spec §3.3 Visibility Matrix (zero `Qi`, `Realm`, `Power Rank`, `Nearest Site GPS`, `Comp/Inst`, `Turn`, hardcoded `[v3]` abilities, `P0–P4`, or raw `(wx, wy)` coords on Beat 1).
  - Mundane `Bag` visible on Beat 1 (`Spirit Stones` hidden until `QI_SENSED`); `protoSkills` shown only when `xp > 0 || rank > 0`.
  - Remote NPC buttons removed from `Chronicle` (strict `dist <= 1` proximity via `InspectorPane`).
  - `Export / Import (CIRPG2:)` and audio/reduced-motion/speed controls moved into `SettingsModal.tsx`.
  - Manual `End Turn` button replaced by compact `Stop / Wait` + `0.5× / 1× / 2×` speed pill.

- [ ] **Step 1: Write failing UI tests in `tests/ui/v4ProgressiveHud.test.tsx`** asserting a fresh `createV4InitialWorldState()` render contains NO `Qi`, `Power Rank`, `P0`, `P1`, `[v3]`, `Comp / Inst`, `CIRPG2:`, or `End Turn` text, DOES render `Forage`, `Observe`, `Bag`, and `Chronicle`, and dynamically reveals `Qi` after unlocking `QI_SENSED`.
- [ ] **Step 2: Run test to verify it fails** — `npx vitest run tests/ui/v4ProgressiveHud.test.tsx`
- [ ] **Step 3: Implement `SettingsModal.tsx` and update `StatusBar.tsx`, `ActionBar.tsx`, `InspectorPane.tsx`, `Drawers.tsx`, and `App.tsx`**
- [ ] **Step 4: Run full verification** — `npm run test && npm run typecheck && VITE_BASE_PATH=/cultivation-idle-rpg/ npm run build`
- [ ] **Step 5: Commit & Push** — `feat(ui): ship progressive Beat 1 Mortal HUD and SettingsModal for Slice A`

---

**After Slice A:** Live browser smoke check on desktop & mobile viewport, then proceed to Slice B (Living World AI & Open Registries).
