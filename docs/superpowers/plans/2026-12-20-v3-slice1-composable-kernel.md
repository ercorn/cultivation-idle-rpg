# v3 Slice 1 — Composable Kernel Implementation Plan

> **For agentic workers:** Execute tasks inline (`executing-plans`) in a fresh branch/worktree (`feat/v3-slice1-kernel`) using TDD (write failing test → verify fail → implement minimal code → verify pass → commit). Do **not** begin implementation until the user approves this plan.

**Goal:** Build the pure, deterministic, data-driven v3 composable kernel inside `src/sim/v3/` — unified `0.0–10.0` `PathDef` traditions, `TAG_INTERACTION_MATRIX` friction/synergy evaluation, the `EffectOp[]` Ability VM, and the 6 bespoke mechanic hooks — wired cleanly into `WorldState`, invariants, migration, `turn.ts`, and `Drawers.tsx` with zero breaking changes to existing v2 saves or tests.

**Architecture:** Additive kernel layered beside `src/sim/v2/`. Existing v2 fields (`foundationQuality`, `bodyStage`, `bloodlineId`, `bloodlinePurity`, `digestionProgress`, `knownAbilities`) stay intact and remain backward-compatible for `CIRPG2:` saves. New v3 modules hold zero React imports, operate strictly via copy-on-write (never mutating `WorldChunk` buffers or `EntityTable` slots in place), and enforce `MAX_ENTITIES = 256` and finite non-negative invariants.

**Tech Stack:** TypeScript 5, Vitest, React 19 (HUD drawer surface only), existing `src/sim/rng.ts`, `src/sim/entities/entityTable.ts`, `src/sim/world/chunk.ts`, `src/sim/world/surfaces.ts`.

**Spec:** [2026-12-20-v3-unified-world-engine-design.md](../specs/2026-12-20-v3-unified-world-engine-design.md)

---

## Global Constraints

- **Pure deterministic `src/sim/`:** Zero `Math.random()`, `Date.now()`, DOM, or React imports in `src/sim/v3/` or `src/sim/data/v3/`.
- **Copy-on-write state:** Every `WorldChunk` buffer mutation and `EntityTable` slot update returns a new cloned buffer/array so React 19 `<StrictMode>` double-invocations remain pure.
- **Bounded capacity:** Respect `MAX_ENTITIES = 256`; `SUMMON_ENTITY` fails gracefully with a chronicle warning when the table is full.
- **Originalized naming only:** All ability, path, and bloodline display names must be original (no copyrighted novel character or continent names).
- **`$0` extra spend:** Zero paid external APIs and zero local Ollama dependencies.
- **Never call `stepTurn`/saves inside React `setState` updaters.**

## Review Focus (Critical Edge Cases)

1. **Multi-path friction stability:** Combining 2+ conflicting paths (e.g., dual `bloodline`, `eldritch` + `arcane`, `eldritch` + `qi`, or 3+ active paths) must never produce `NaN`, `Infinity`, negative HP/lifespan, or unbounded instability (> `100`).
2. **Bounded synergies:** Rare tag resonances (`arcane`+`formation`, `flesh`+`totem`, `astral`+`qi`, `alchemy`+`bloodline`) must stack deterministically with explicit upper caps and never invert friction below `0`.
3. **`runEffectOps()` summon cap & COW immutability:** Calling `SUMMON_ENTITY` when `activeCount === MAX_ENTITIES` must return safely without overflowing `slots`; `SPAWN_SURFACE`/`ALTER_TERRAIN` must clone the touched `WorldChunk` and append its key to `dirtyChunkKeys`.
4. **All 6 mechanic hooks invariant safety:** `FoundationGrading`, `ActingDigestion`, `BloodlineSynthesis`, `CognitiveWorld`, `AstralGateRisk`, and `FormationArray` must clamp all outputs (`[0, 100]` for quality/purity/digestion/stability, valid integer tiers, non-negative resources) so `validateWorldState()` always passes afterward.
5. **Backward compatibility:** All 67 existing tests must continue passing, and legacy `CIRPG2:` saves missing new optional/defaulted v3 fields (`activePaths`, `pathStages`, `foundationGrade`, `cognitiveStability`, `astralLayer`) must hydrate cleanly through `migrateWorldState()`.

---

## Task 1: Unified `PathDef` Traditions (`0.0–10.0`) & `TAG_INTERACTION_MATRIX`

**Files:**
- Create: `src/sim/v3/paths.ts`
- Create: `src/sim/v3/tagMatrix.ts`
- Create: `src/sim/data/v3/paths.ts`
- Create: `tests/sim/v3/pathsMatrix.test.ts`

**Interfaces & Scope:**
- `AffinityTag`: `'qi' | 'flesh' | 'eldritch' | 'bloodline' | 'arcane' | 'astral' | 'totem' | 'formation' | 'alchemy'`.
- `PathStageDef`: `{ index: number; label: string; powerTier: number; breakthroughCost: number; lifespanBonusYears: number }`.
- `PathDef`: `{ id: string; name: string; tags: readonly AffinityTag[]; primaryResource: 'qi' | 'stamina' | 'spirituality' | 'comprehension'; stages: readonly PathStageDef[]; frictionProfile: string }`.
- Populate 7 originalized traditions in `src/sim/data/v3/paths.ts` covering all 11 books' families mapped across `0.0–10.0`:
  1. `orthodox_qi` (Meridian Qi — `qi`, `formation`)
  2. `body_tempering` (Iron-to-Undying Flesh — `flesh`)
  3. `pathway_sequence` (Resonant Sequence — `eldritch`)
  4. `bloodline_warlock` (Ancestral Bloodline — `bloodline`, `alchemy`)
  5. `arcane_cognitive` (Geometric Arcana — `arcane`, `formation`)
  6. `astral_constellation` (Star-Gate Cultivation — `astral`, `qi`)
  7. `totem_berserker` (Primal Totem — `totem`, `flesh`)
- `evaluateTagInteractions(activeTags: readonly AffinityTag[], activePathCount: number, bloodlineCount: number)`:
  - Returns `{ frictions: InteractionEffect[]; synergies: InteractionEffect[]; instabilityDelta: number; lifespanDragMult: number; comprehensionDragMult: number; formationEfficiencyBonus: number; backlashReduction: number; nightQiRecoveryBonus: number; bloodlineRejectionMult: number }`.
  - Pure, deterministic, explicitly capped (`lifespanDragMult >= 1.0`, `backlashReduction <= 0.5`, `bloodlineRejectionMult >= 0.5`).
- `getNormalizedPowerTier(pathStages: Record<string, number>): number` — computes overall highest/blended power tier on `[0.0, 10.0]`.

**TDD Steps:**
1. Write `tests/sim/v3/pathsMatrix.test.ts` testing:
   - All 7 `PathDef`s start at `powerTier === 0.0`, end at `powerTier === 10.0`, and are strictly ascending.
   - Dual `bloodline` triggers **Bloodline Rejection**; adding `alchemy` halves rejection via **Purification Catalyst**.
   - `eldritch` + `arcane` triggers **Cognitive Dissonance**; `eldritch` + `qi` triggers **Qi Deviation Risk**.
   - 3+ active paths apply multiplying lifespan & comprehension drag (bounded, never `NaN`).
   - All 4 rare synergies (`arcane`+`formation`, `flesh`+`totem`, `astral`+`qi`, `alchemy`+`bloodline`) trigger deterministically and respect caps.
2. Run `npx vitest run tests/sim/v3/pathsMatrix.test.ts` → expect FAIL (modules missing).
3. Implement `src/sim/v3/paths.ts`, `src/sim/v3/tagMatrix.ts`, and `src/sim/data/v3/paths.ts`.
4. Run `npx vitest run tests/sim/v3/pathsMatrix.test.ts` → expect PASS.
5. Commit: `feat(v3): add normalized 0-10 path definitions and tag interaction matrix`.

---

## Task 2: Composable `EffectOp[]` Ability VM

**Files:**
- Create: `src/sim/v3/effectVm.ts`
- Create: `src/sim/data/v3/abilities.ts`
- Create: `tests/sim/v3/effectVm.test.ts`

**Interfaces & Scope:**
- `AbilityV3Def` matching spec §3 (`id`, `name`, `pathId`, `minTier`, `tags`, `slot`, `targeting`, `costs`, `ops`, `evolutions?`, `sourceRefs?`).
- 10 `EffectOp` discriminated-union primitives:
  - `DAMAGE` (`amount`, `element`, `scaleAttr?`, `elevationMult?`)
  - `HEAL_OR_RESOURCE` (`resource`, `amount`)
  - `APPLY_STATUS` (`status`, `bit`)
  - `CLEANSE_STATUS` (`bit`)
  - `SPAWN_SURFACE` (`surface`, `ttl`, `radius?`)
  - `DISPLACE` (`mode: 'knockback' | 'pull' | 'blink'`, `distance`)
  - `SUMMON_ENTITY` (`kind`, `hp`, `atk`, `def`, `speed`, `maxActiveForOwner?`)
  - `SEAL_OR_STEAL` (`mode: 'seal' | 'steal'`, `turns`)
  - `ALTER_TERRAIN` (`terrain`, `radius?`)
  - `AURA_SUPPRESS` (`radius`, `tierAdvantageRequired`)
  - `SELF_BACKLASH` (`hpCost?`, `staminaCost?`, `instabilityDelta?`)
- `runEffectOps(state: WorldState, actorSlot: number, targetWx: number, targetWy: number, ops: readonly EffectOp[], abilityTags?: readonly AffinityTag[]): WorldState`:
  - Uses copy-on-write cloning (`cloneChunk` + `markChunkDirty`, cloned `entities.slots`).
  - Applies `evaluateTagInteractions` backlash reduction where applicable.
  - Enforces `MAX_ENTITIES = 256` on `SUMMON_ENTITY` and clamps all entity HP/Qi/Stamina and `instability`.
- Seed `src/sim/data/v3/abilities.ts` with 6+ originalized multi-tradition sample abilities demonstrating every `EffectOp` family (e.g., *Meridian Sword Arc*, *Cinder Rune Field*, *Whispered Gaze*, *Crimson Sovereign Fist*, *Star-Step Blink*, *Spirit Blade Projection*).

**TDD Steps:**
1. Write `tests/sim/v3/effectVm.test.ts` testing:
   - `DAMAGE` + `HEAL_OR_RESOURCE` + `APPLY_STATUS` / `CLEANSE_STATUS` clamp correctly and do not mutate input `state`.
   - `SPAWN_SURFACE` and `ALTER_TERRAIN` clone touched `WorldChunk` (original chunk buffer unchanged) and mark `dirtyChunkKeys`.
   - `DISPLACE` moves entities within valid tiles; `knockback` applies wall-slam bonus when blocked.
   - `SUMMON_ENTITY` spawns into `EntityTable` and fails safely (no throw, chronicle warning) when `MAX_ENTITIES` is reached.
   - `SEAL_OR_STEAL`, `AURA_SUPPRESS`, and `SELF_BACKLASH` respect bounds (`instability <= 100`, `hp >= 0`).
2. Run `npx vitest run tests/sim/v3/effectVm.test.ts` → expect FAIL.
3. Implement `src/sim/v3/effectVm.ts` and `src/sim/data/v3/abilities.ts`.
4. Run `npx vitest run tests/sim/v3/effectVm.test.ts` → expect PASS.
5. Commit: `feat(v3): add composable EffectOp ability VM and starter ability pack`.

---

## Task 3: Six Targeted Bespoke Mechanic Hooks

**Files:**
- Create: `src/sim/v3/hooks.ts`
- Create: `tests/sim/v3/hooks.test.ts`

**Interfaces & Scope:**
Pure functions returning updated state slices (or structured delta results) for the 6 spec §3 hooks:
1. `evaluateFoundationGrade(quality: number): 'Flawed' | 'Common' | 'Earth' | 'Heaven' | 'Perfect'` + `applyFoundationBreakthrough(state, bonusQuality)` — clamps `[0, 100]`, updates `foundationGrade` and ceiling multipliers.
2. `applyActingDigestion(state, matchScore: number): WorldState` — advances `digestionProgress` toward `100`, reduces `instability` proportionally when matching in-world actions.
3. `synthesizeBloodline(state, newBloodlineId: string, donorPurity: number, hasPurifier: boolean): WorldState` — handles purity merging, Ancestor Tier Ceiling, and **Bloodline Rejection** backlash (halved when `alchemy` synergy / purifier present).
4. `observeCognitiveWorld(state, noveltyScore: number, contradictionRisk: number): { state: WorldState; paradigmShock: boolean }` — advances `comprehension`, may trigger **Paradigm Shock** (drops `cognitiveStability`, grants burst comprehension, clamps `[0, 100]`).
5. `attemptAstralGateBond(state, targetLayer: number): { state: WorldState; succeeded: boolean; backlashDamage: number }` — allows risky early bonding with higher `astralLayer` at escalating deterministic backlash risk.
6. `etchFormationArray(state, centerWx: number, centerWy: number, radius: number, surfaceType: number, ttl: number): WorldState` — etches a copy-on-write multi-tile rune pattern onto chunks and marks them dirty.

**TDD Steps:**
1. Write `tests/sim/v3/hooks.test.ts` covering all 6 hooks including boundary clamps (`0`, `100`, negative inputs, high astral layer risk, COW verification on `etchFormationArray`).
2. Run `npx vitest run tests/sim/v3/hooks.test.ts` → expect FAIL.
3. Implement `src/sim/v3/hooks.ts`.
4. Run `npx vitest run tests/sim/v3/hooks.test.ts` → expect PASS.
5. Commit: `feat(v3): add six composable cultivation mechanic hooks`.

---

## Task 4: Wire v3 Kernel into `WorldState`, Persistence, `turn.ts`, & HUD

**Files:**
- Modify: `src/sim/v2/state.ts`
- Modify: `src/sim/v2/invariants.ts`
- Modify: `src/sim/v2/migrate.ts`
- Modify: `src/sim/v2/turn.ts`
- Modify: `src/ui/components/Drawers.tsx`
- Create: `tests/sim/v3/integration.test.ts`

**Interfaces & Scope:**
- Add to `WorldState['cultivator']` (with safe defaults in `createInitialWorldState` and `migrateWorldState` so existing `CIRPG2:` saves load cleanly):
  - `activePaths: string[]` (default `['orthodox_qi']`)
  - `pathStages: Record<string, number>` (default `{ orthodox_qi: 0 }`)
  - `foundationGrade: 'Flawed' | 'Common' | 'Earth' | 'Heaven' | 'Perfect'` (default `'Common'`)
  - `cognitiveStability: number` (default `100`, clamped `[0, 100]`)
  - `astralLayer: number` (default `0`, integer `>= 0`)
- Validate all 5 new fields in `src/sim/v2/invariants.ts`.
- Add 4 new action variants in `src/sim/v2/turn.ts`:
  - `CAST_V3_ABILITY` (`abilityId`, `targetWx`, `targetWy`) — validates costs/range/LoS, calls `runEffectOps()`, deducts resources & action economy.
  - `ADVANCE_PATH` (`pathId`) — activates a new path or advances its stage (applying `evaluateTagInteractions` friction/synergy + `FoundationGrading`).
  - `SYNTHESIZE_BLOODLINE` (`bloodlineId`, `donorPurity`, `hasPurifier`) — delegates to `synthesizeBloodline()`.
  - `ETCH_FORMATION` (`centerWx`, `centerWy`, `radius?`) — delegates to `etchFormationArray()`.
- Surface active paths, `0.0–10.0` normalized power tier, active frictions/synergies, `foundationGrade`, `cognitiveStability`, `astralLayer`, and castable v3 abilities in `src/ui/components/Drawers.tsx`.

**TDD Steps:**
1. Write `tests/sim/v3/integration.test.ts` testing:
   - `CIRPG2:` legacy save missing v3 fields migrates cleanly and passes `validateWorldState()`.
   - Full round-trip: `ADVANCE_PATH` (including multi-path friction) → `CAST_V3_ABILITY` → `SYNTHESIZE_BLOODLINE` → `ETCH_FORMATION` → `serializeWorldState()` → `migrateWorldState()`.
   - Every intermediate state passes `validateWorldState()`.
2. Run `npx vitest run tests/sim/v3/integration.test.ts` → expect FAIL.
3. Implement minimal edits in `state.ts`, `invariants.ts`, `migrate.ts`, `turn.ts`, and `Drawers.tsx`.
4. Run full verification:
   - `npm run test`
   - `npm run typecheck`
   - `VITE_BASE_PATH=/cultivation-idle-rpg/ npm run build`
   - `cd tools/lore-ingest && uv run pytest -v`
5. Commit: `feat(v3): integrate composable kernel into WorldState, turn loop, and HUD`.
