# Phase 1: Playable Core Spine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Phase 1 of the Cultivation Idle RPG—a playable, offline-capable Vite + React + Tailwind PWA backed by a pure deterministic TypeScript simulation core covering Realms 0–3, Comprehension-gated breakthroughs, 5-part Body Tempering, Alchemy, a branching Secret Realm with turn-based combat, and transactional IndexedDB persistence.

**Architecture:** Strict Handmade/TigerStyle split between `src/sim/` (zero DOM/React/wall-clock dependencies, flat JSON-serializable `GameState`, embedded `XorShift32` RNG, explicit invariant assertions) and `src/ui/` + `src/storage/` (mobile-first Ink-Wash & Eldritch Parchment React UI and staged IndexedDB persistence).

**Tech Stack:** Vite, React 19, TypeScript (strict), Tailwind CSS v4, `vite-plugin-pwa`, Vitest, `fake-indexeddb` (for storage unit tests).

**Spec:** [2026-12-05-cultivation-idle-rpg-design.md](../specs/2026-12-05-cultivation-idle-rpg-design.md)

## Global Constraints

- `src/sim/` MUST have zero imports from `react`, `react-dom`, DOM globals, `Math.random`, or `Date.now`.
- Every `tick(state, dtSeconds)` and `dispatch(state, action)` call MUST pass `validateGameState(state)` with no `NaN`/`Infinity`, negative resource counts, or out-of-bounds indices.
- `GameState` schema starts at `version: 1` and remains plain JSON-serializable with a bounded `log` ring buffer (`MAX_LOG_ENTRIES = 100`).
- Offline catch-up runs deterministic bounded chunks (`OFFLINE_STEP_SECONDS = 10`, capped at `MAX_OFFLINE_SECONDS = 7 * 86400`).
- UI follows the Ink-Wash & Eldritch Parchment palette (`#0e1116` obsidian, `#161b22` ink panels, `#e6dfd3` parchment, `#4fa889` jade, `#d4a853` gold, `#c94a4a` crimson) with mobile `<768px` bottom nav and desktop `>=768px` sidebar.

## Review Focus

- **Offline catch-up hitting Lifespan cap mid-window:** Returning after days offline when `ageYears` crosses `lifespanYears` must halt progression cleanly at the Samsara/lifespan threshold without producing negative stats or infinite loops.
- **Forced breakthrough at `instability >= 100`:** Forcing a breakthrough when `comprehension < required` must clamp `instability` to `[0, 100]`, trigger Qi Deviation (`foundationWoundedTicks`, +5y age, Qi loss), and never leave `realmIndex` in a half-advanced state.
- **Corrupted or missing IndexedDB primary save:** If `cultivation_save_primary` fails JSON parse or schema validation, loader must fall back to `cultivation_save_backup` (or clean `createInitialState`) rather than throwing or overwriting good backup data.
- **Zero-HP / Defeat during Secret Realm combat:** Losing a Secret Realm fight must exit `expedition`, set `hp = 1`, apply `foundationWoundedTicks`, deduct `5` years from lifespan/add age, and leave `dispatch` ready for recovery actions.
- **Rapid/negative/fractional `dtSeconds` in `tick()`:** Passing `dtSeconds <= 0` must be a safe no-op (or rejected cleanly by assertion in dev); large `dtSeconds` must step deterministically so `1000 * 1s` ticks match `1 * 1000s` offline catch-up within rounding tolerance.

---

### Task 1: Project Scaffolding & Tooling

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/index.css`, `src/main.tsx`, `src/ui/App.tsx`
- Test: `tests/smoke.test.ts`

**Interfaces:**
- Consumes: none
- Produces: Working `npm run test`, `npm run typecheck`, `npm run build` scripts with Vite + React + TypeScript strict mode + Tailwind v4 + `vite-plugin-pwa` + Vitest.

- [ ] **Step 1: Initialize Vite + React + TypeScript + Tailwind + Vitest project**

Scaffold `package.json` with `react`, `react-dom`, `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `vite-plugin-pwa`, `vitest`, `@testing-library/react`, `jsdom`, `fake-indexeddb`, `typescript`. Configure `tsconfig.json` with `"strict": true`, `"noUncheckedIndexedAccess": true`, and `"types": ["vitest/globals"]`.

- [ ] **Step 2: Add PWA manifest & Tailwind Ink-Wash theme tokens**

Configure `vite-plugin-pwa` in `vite.config.ts` (app name, standalone display, `#0e1116` theme/background color) and define the CSS variables/theme colors (`#0e1116`, `#161b22`, `#e6dfd3`, `#4fa889`, `#d4a853`, `#c94a4a`) in `src/index.css`.

- [ ] **Step 3: Write smoke test in `tests/smoke.test.ts`**

```ts
import { describe, it, expect } from 'vitest';

describe('toolchain smoke check', () => {
  it('runs vitest in strict TypeScript', () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 4: Verify `test`, `typecheck`, and `build`**

Run: `npm run test && npm run typecheck && npm run build`
Expected: All commands exit 0.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json tsconfig.json vite.config.ts index.html src/ tests/
git commit -m "chore: scaffold Vite React TS Tailwind PWA and Vitest"
```

---

### Task 2: Deterministic RNG, Core State Schema & TigerStyle Invariants

**Files:**
- Create: `src/sim/rng.ts`, `src/sim/state.ts`, `src/sim/invariants.ts`, `src/sim/log.ts`
- Test: `tests/sim/invariants.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `nextUint32(rngState: number): [number, number]` and `nextFloat01(rngState: number): [number, number]` in `src/sim/rng.ts`
  - `GameState`, `IdleActivity`, `FoundationGrade`, `RealmStage`, `BodyVolumeId`, `CURRENT_STATE_VERSION = 1`, `MAX_LOG_ENTRIES = 100`, `createInitialState(seed?: number): GameState` in `src/sim/state.ts`
  - `assertSim(cond: boolean, msg: string): asserts cond` and `validateGameState(state: GameState): void` in `src/sim/invariants.ts`
  - `appendLog(state: GameState, entry: Omit<LogEntry, 'tick'>): GameState` in `src/sim/log.ts`

- [ ] **Step 1: Write failing tests in `tests/sim/invariants.test.ts`**

Write tests verifying:
1. `nextUint32` with identical seeds produces identical sequences and never returns `0` as `rngState` when seeded with `0` (fallback seed `0x9e3779b9`).
2. `createInitialState(12345)` passes `validateGameState`.
3. `validateGameState` throws on `qi: -1`, `qi: NaN`, `qi > qiCap`, `instability: 101`, and `realmIndex: -1`.
4. `appendLog` caps `state.log.length` at `100` (FIFO eviction of oldest entry).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/invariants.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `rng.ts`, `state.ts`, `invariants.ts`, `log.ts`**

Implement pure `XorShift32` (normalizing `0` seed to `0x9e3779b9`), flat `GameState` matching Spec §3.1 (including `body` 5 volumes, `bloodline`, `pathway`, `astral`, `inventory`, `expedition`, `clearedRealms`, `samsara`, `log`), `validateGameState` assertions, and bounded `appendLog`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/sim/invariants.test.ts`
Expected: PASS (4+ tests).

- [ ] **Step 5: Commit**

```bash
git add src/sim/rng.ts src/sim/state.ts src/sim/invariants.ts src/sim/log.ts tests/sim/invariants.test.ts
git commit -m "feat(sim): add Xorshift32 RNG, flat GameState, and invariants"
```

---

### Task 3: Phase 1 Static Data Tables (Realms 0–3, Body Volumes, Gongfa, Items, Secret Realm)

**Files:**
- Create: `src/sim/data/realms.ts`, `src/sim/data/body.ts`, `src/sim/data/gongfa.ts`, `src/sim/data/items.ts`, `src/sim/data/secretRealms.ts`
- Test: `tests/sim/data.test.ts`

**Interfaces:**
- Consumes: `src/sim/state.ts` types (`FoundationGrade`, `BodyVolumeId`)
- Produces:
  - `REALMS`: Realms 0–3 (*Mortal*, *Qi Condensation* 1–9, *Foundation Establishment* Early/Mid/Late/Peak, *Core Formation* Early/Mid/Late/Peak) with `lifespanYears`, `baseQiCap`, `requiredComprehension`, `subStageCount`, and `FOUNDATION_MULTIPLIERS` (`flawed: 1.0`, `earth: 1.25`, `heaven: 1.6`, `perfect: 2.2`).
  - `BODY_VOLUMES`: 5 *Undying Codex* volumes (`skin`, `strength`, `tendons`, `bones`, `blood`) with stat-per-rank formulas & core costs.
  - `GONGFA_TABLE`: 4 starter-to-Core scriptures (*Longevity Qi Breathing Art*, *Crimson Flame Lotus Scripture*, *Taiji Yin-Yang Circulation*, *Starlight Body Mantra*) with Qi/Comprehension multipliers and combat skills.
  - `ITEMS_TABLE` & `ALCHEMY_RECIPES`: Herbs, Beast Cores, Spirit Stones, Healing Pill, Stabilization Pill, Foundation Pill.
  - `SECRET_REALMS`: `"whispering_mist_valley"` (Realm 1–2) & `"crimson_gorge"` (Realm 2–3) enemy pools, boss definitions, and loot tables.

- [ ] **Step 1: Write failing tests in `tests/sim/data.test.ts`**

Assert monotonic `baseQiCap`, `requiredComprehension`, and `lifespanYears` across `REALMS[0..3]`, verify all 5 `BODY_VOLUMES` exist, verify all `ALCHEMY_RECIPES` reference valid item IDs in `ITEMS_TABLE`, and verify `SECRET_REALMS` boss IDs exist.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/data.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/sim/data/*.ts` tables**

Create frozen (`as const`) flat lookup tables and helper accessors (`getRealmDef`, `getEffectiveQiCap(state)`, `getCultivatorStats(state)`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/sim/data.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/data/ tests/sim/data.test.ts
git commit -m "feat(sim): add Phase 1 realms, body tempering, gongfa, item, and secret realm tables"
```

---

### Task 4: Idle Tick Engine, Aging, Instability & Offline Catch-up

**Files:**
- Create: `src/sim/tick.ts`
- Test: `tests/sim/tick.test.ts`

**Interfaces:**
- Consumes: `src/sim/state.ts`, `src/sim/invariants.ts`, `src/sim/data/*`, `src/sim/rng.ts`, `src/sim/log.ts`
- Produces:
  - `DAYS_PER_YEAR = 365`, `TICKS_PER_DAY = 10` (10s = 1 day, or `1/3650` year per second — exact spec constant `SECONDS_PER_DAY = 10`)
  - `tick(state: GameState, dtSeconds: number): GameState`
  - `catchUpOffline(state: GameState, elapsedSeconds: number): { state: GameState; simulatedSeconds: number; hitLifespan: boolean }`

- [ ] **Step 1: Write failing tests in `tests/sim/tick.test.ts`**

Write tests verifying:
1. `meditate` increases `qi` clamped to `qiCap`, reduced by 30% when `foundationWoundedTicks > 0`.
2. `study` increases `comprehension` clamped to `comprehensionCap`.
3. `temper_body` consumes Spirit Stones/Beast Cores (or pauses cleanly with a log entry if out of materials) and advances target `body[volume]`.
4. `alchemy` converts ingredients into pills when materials suffice.
5. **Review Focus — Determinism equivalence:** `1000` calls of `tick(s, 1)` produce the exact same `qi`, `comprehension`, `ageYears`, and `rngState` as `catchUpOffline(s, 1000)`.
6. **Review Focus — Lifespan cap:** Catching up past `lifespanYears` stops aging cleanly at `lifespanYears`, flags `hitLifespan: true`, and preserves valid invariants.
7. **Review Focus — Zero/negative `dtSeconds`:** `tick(s, 0)` returns state unchanged.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/tick.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `tick` and `catchUpOffline` in `src/sim/tick.ts`**

Implement fixed-step accumulation inside `catchUpOffline` (`OFFLINE_STEP_SECONDS = 10`, capped at `7 * 86400`), passive `instability` decay during `meditate`/`study`, `foundationWoundedTicks` countdown, and `validateGameState` on return.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/sim/tick.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/tick.ts tests/sim/tick.test.ts
git commit -m "feat(sim): implement deterministic idle tick and offline catch-up"
```

---

### Task 5: Player Actions, Comprehension-Gated Breakthroughs & Alchemy Dispatch

**Files:**
- Create: `src/sim/dispatch.ts`
- Test: `tests/sim/dispatch.test.ts`

**Interfaces:**
- Consumes: `src/sim/state.ts`, `src/sim/invariants.ts`, `src/sim/data/*`, `src/sim/rng.ts`, `src/sim/log.ts`
- Produces:
  - `GameAction` discriminated union: `SET_ACTIVITY`, `ATTEMPT_BREAKTHROUGH` (`{ force: boolean; foundationGrade?: FoundationGrade }`), `EQUIP_GONGFA`, `CONSUME_PILL`, `TRIGGER_SAMSARA`, `CLEAR_EXPEDITION`
  - `dispatch(state: GameState, action: GameAction): GameState`

- [ ] **Step 1: Write failing tests in `tests/sim/dispatch.test.ts`**

Write tests verifying:
1. `ATTEMPT_BREAKTHROUGH` succeeds cleanly when `qi >= qiCap` and `comprehension >= required`, advancing `subStage` (or `realmIndex` up to Realm 3), updating `qiCap` & `lifespanYears`, and locking `foundationGrade` on Realm 1→2 breakthrough.
2. `ATTEMPT_BREAKTHROUGH` with `force: false` is blocked (logs reason) if `comprehension < required`.
3. **Review Focus — Forced breakthrough & Qi Deviation:** `ATTEMPT_BREAKTHROUGH` with `force: true` when `comprehension < required` spikes `instability` (clamped `<= 100`) and triggers Qi Deviation (`foundationWoundedTicks > 0`, `+5` years age, Qi reduced) deterministically without corrupting `realmIndex`.
4. `CONSUME_PILL` heals `hp` / reduces `instability` and decrements inventory count (no-op if count is 0).
5. `TRIGGER_SAMSARA` increments `samsara.lives`, converts progress into permanent `samsara.daoInsights`, resets realm/body/inventory/age, and validates invariants.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/dispatch.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `dispatch` in `src/sim/dispatch.ts`**

Implement pure action handlers with TigerStyle preconditions/postconditions and `validateGameState` before returning.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/sim/dispatch.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/dispatch.ts tests/sim/dispatch.test.ts
git commit -m "feat(sim): implement dispatch actions, comprehension breakthroughs, and Samsara"
```

---

### Task 6: Secret Realm Branching Node Map & Tactical Turn-Based Combat

**Files:**
- Create: `src/sim/expedition.ts`, `src/sim/combat.ts`
- Modify: `src/sim/dispatch.ts` (wire `START_EXPEDITION`, `ADVANCE_NODE`, `COMBAT_ACTION`, `RETREAT_EXPEDITION`)
- Test: `tests/sim/combat.test.ts`

**Interfaces:**
- Consumes: `src/sim/state.ts`, `src/sim/rng.ts`, `src/sim/data/secretRealms.ts`, `src/sim/data/gongfa.ts`, `src/sim/invariants.ts`
- Produces:
  - `generateExpedition(realmId: string, rngState: number): { expedition: ExpeditionState; nextRng: number }`
  - `stepExpeditionNode(state: GameState, nodeId: string): GameState`
  - `resolveCombatTurn(state: GameState, move: CombatMove): GameState`

- [ ] **Step 1: Write failing tests in `tests/sim/combat.test.ts`**

Write tests verifying:
1. `generateExpedition("whispering_mist_valley", seed)` produces a deterministic 4-layer DAG ending in a `RealmBoss` node.
2. Stepping onto a `DaoMonument` or `SpiritVein` node grants Comprehension or Qi/Healing and marks the node visited.
3. Stepping onto a `BeastLair` or `RealmBoss` initializes `CombatState`; `resolveCombatTurn` executes player move (`basic`, `gongfa`, `pill`) + enemy counter-turn using deterministic RNG, decrements cooldowns, and awards loot + `clearedRealms` increment on victory.
4. **Review Focus — Combat defeat setback:** When player `hp` reaches `0`, combat ends immediately, `expedition` clears to `null`, `hp` is set to `1`, `foundationWoundedTicks` is applied, and `ageYears` increases by `5` (clamped at `lifespanYears`), passing `validateGameState`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/combat.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `expedition.ts`, `combat.ts`, and wire actions into `dispatch.ts`**

Implement deterministic DAG generation (`BeastLair`, `DaoMonument`, `AncientRuin`, `SpiritVein`, `RealmBoss`), speed-ordered turn resolution, Gongfa skill cooldowns/Qi cost, and defeat setback handling.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/sim/combat.test.ts tests/sim/dispatch.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/expedition.ts src/sim/combat.ts src/sim/dispatch.ts tests/sim/combat.test.ts
git commit -m "feat(sim): add Secret Realm node maps and turn-based combat"
```

---

### Task 7: Transactional IndexedDB Persistence, Schema Migration & Export/Import

**Files:**
- Create: `src/sim/migrate.ts`, `src/storage/indexedDb.ts`, `src/storage/exportImport.ts`
- Test: `tests/storage/persistence.test.ts`

**Interfaces:**
- Consumes: `src/sim/state.ts`, `src/sim/invariants.ts`
- Produces:
  - `migrateState(raw: unknown): GameState` in `src/sim/migrate.ts`
  - `saveStateTransactional(state: GameState): Promise<void>` and `loadStateTransactional(): Promise<GameState>` in `src/storage/indexedDb.ts`
  - `exportSaveString(state: GameState): string` and `importSaveString(encoded: string): GameState` in `src/storage/exportImport.ts`

- [ ] **Step 1: Write failing tests in `tests/storage/persistence.test.ts`**

Using `fake-indexeddb/auto`, write tests verifying:
1. `saveStateTransactional` writes staging → verifies → promotes to `cultivation_save_primary` while rotating prior primary to `cultivation_save_backup`.
2. **Review Focus — Corrupted primary fallback:** Corrupting `cultivation_save_primary` causes `loadStateTransactional` to recover `cultivation_save_backup` cleanly without throwing.
3. `exportSaveString` → `importSaveString` round-trips an exact `GameState` (including `rngState` and `expedition`), and invalid strings throw a clear validation error.
4. `migrateState` rejects non-object/unrecognized future versions and upgrades valid v1 snapshots cleanly.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/persistence.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `migrate.ts`, `indexedDb.ts`, and `exportImport.ts`**

Implement staged IndexedDB persistence, UTF-8 safe Base64 export/import with prefix `CIRPG1:`, and strict validation via `validateGameState`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/storage/persistence.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/migrate.ts src/storage/ src/ tests/storage/persistence.test.ts
git commit -m "feat(storage): add transactional IndexedDB persistence, migration, and export/import"
```

---

### Task 8: Ink-Wash & Eldritch Parchment Responsive PWA UI

**Files:**
- Create: `src/ui/useGameEngine.ts`, `src/ui/components/HeaderStrip.tsx`, `src/ui/components/NavShell.tsx`, `src/ui/tabs/CultivateTab.tsx`, `src/ui/tabs/BodyBloodTab.tsx`, `src/ui/tabs/ExploreTab.tsx`, `src/ui/tabs/AlchemyGearTab.tsx`, `src/ui/tabs/DaoLogTab.tsx`
- Modify: `src/ui/App.tsx`, `src/main.tsx`, `index.html`
- Test: `tests/ui/App.test.tsx`

**Interfaces:**
- Consumes: `src/sim/tick.ts`, `src/sim/dispatch.ts`, `src/sim/data/*`, `src/storage/*`
- Produces: Complete mobile-first + desktop responsive PWA wired to `useGameEngine` (1s deterministic sim loop, 10s autosave + `visibilitychange` flush, offline catch-up banner).

- [ ] **Step 1: Write failing UI integration test in `tests/ui/App.test.tsx`**

Using `@testing-library/react` + `jsdom` + `fake-indexeddb/auto`:
1. Render `<App />`, verify HeaderStrip displays `Mortal`, `Qi`, `Comprehension`, `Stability`, and `Age`.
2. Switch tabs (`Cultivate`, `Body & Blood`, `Explore`, `Alchemy & Gear`, `Dao & Log`) and verify each panel renders without crashing.
3. Click `Start Expedition` in `Explore` tab, step into an encounter, and verify combat/node UI updates state cleanly.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ui/App.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `useGameEngine.ts`, `HeaderStrip.tsx`, `NavShell.tsx`, and the 5 tabs**

Build the Ink-Wash & Eldritch Parchment UI (`#0e1116` obsidian, `#161b22` panels, `#e6dfd3` parchment, `#4fa889` jade, `#d4a853` gold, `#c94a4a` crimson):
- **HeaderStrip:** Persistent top bar showing Realm/Sub-stage, Qi/Cap bar, Comprehension bar, Instability meter, Age/Lifespan, and Wounded indicator.
- **NavShell:** Fixed bottom nav on `<768px`, fixed left sidebar on `>=768px`.
- **CultivateTab:** Idle focus buttons (`Meditate`, `Study`, `Temper Body`, `Alchemy`), Breakthrough card (with Foundation Grade selector at Realm 1→2 and explicit Forced Breakthrough warning), 3 Gongfa equip slots.
- **BodyBloodTab:** 5 *Undying Codex* volume progress cards + Phase 2 preview badges for Bloodline Synthesis & Pathways.
- **ExploreTab:** Secret Realm selector, interactive branching SVG/grid Node Map, and Turn-Based Combat Arena (`Basic Strike`, equipped `Gongfa`, `Pill`, `Retreat`).
- **AlchemyGearTab:** Recipe crafter (Healing, Stabilization, Foundation Pills) + Inventory list.
- **DaoLogTab:** Permanent Dao Insights / Samsara panel, Export/Import Save string UI, and bounded Event Log.

- [ ] **Step 4: Run full test suite, typecheck, and production build**

Run: `npm run test && npm run typecheck && npm run build`
Expected: All tests pass, zero TypeScript errors, Vite PWA build succeeds cleanly.

- [ ] **Step 5: Commit**

```bash
git add index.html src/ tests/ui/App.test.tsx
git commit -m "feat(ui): build responsive Ink-Wash & Eldritch Parchment PWA shell and tabs"
```
