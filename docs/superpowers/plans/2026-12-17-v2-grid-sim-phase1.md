# Cultivation Grid Sim (v2) — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Phase 1 of the v2 Cultivation Grid Sim—a data-oriented, turn-based `32×32` chunked roguelike + tactical CRPG + Living World Sim with *Proto23* survival/repetition skilling, causal weather, Canvas2D camera, and `CIRPG2:` IndexedDB persistence, keeping all content tables cleanly swappable after deeper novel research.

**Architecture:** Handmade/Ryan Fleury/TigerStyle split: pure TypeScript `src/sim/` (`TypedArray` `WorldChunk`s, flat fixed-slot `EntityTable`, zero DOM/React/`Math.random`/`Date.now`, explicit `assertSim` invariants, and decoupled `src/sim/data/` content tables) paired with a responsive Canvas2D viewport + React HUD (`src/ui/`) and transactional IndexedDB persistence (`src/storage/`).

**Tech Stack:** Vite 7, React 19, TypeScript (strict), Tailwind CSS v4, `vite-plugin-pwa`, Vitest, `fake-indexeddb`, `@testing-library/react`, `jsdom`.

**Spec:** [2026-12-16-v2-grid-sim-design.md](../specs/2026-12-16-v2-grid-sim-design.md)

## Global Constraints

- `src/sim/` MUST have zero imports from `react`, `react-dom`, DOM globals, `Math.random`, or `Date.now`.
- Every world/turn/offline transition MUST pass `validateWorldState(state)` with no `NaN`/`Infinity`, negative HP/Stamina/Qi, or out-of-bounds entity/chunk indices.
- All content definitions (realms, surfaces, reaction combos, abilities, items, skills, biomes) MUST live in `src/sim/data/` as plain read-only tables so they can be replaced or expanded after deeper novel research without touching engine logic.
- `WorldState` uses `version: 2`, stores only mutated chunks in `dirtyChunks`, and caps `chronicle` at `100` entries.
- No artificial realm/level locks on the tactical ruleset: Movement + Main Action + Swift Action, elevation, knockback, and surface reactions are live from Tick 1.

## Review Focus

- **Chunk boundary crossing & camera panning across negative coordinates:** Walking across `(0, 0)` into `(-1, 0)` must map `(wx, wy)` to chunk `(-1, 0)` local `(31, 0)` using Euclidean floor modulo (`((n % 32) + 32) % 32`), never JS `%` negative remainders.
- **Surface reaction infinite recursion / chain shock loops:** Triggering `Lightning + SpiritWater` Chain Shock or `Fire + OilMiasma` Detonation across adjacent tiles must use a visited set/bounded BFS so connected wet/oil tiles never infinite-loop.
- **Low-stamina `eff%` & `0 dp` durability floor:** Stamina dropping to `0` must clamp `effPct` to `[25, 100]` and `0 dp` gear must clamp effectiveness cleanly without producing `0`-divide `NaN` or negative damage.
- **Offline Living World Sim without runaway entity overflow:** Advancing `stepWorldOffline` over days must keep `EntityTable` within `MAX_ENTITIES = 256` by recycling/despawning out-of-range entities before spawning new migrations/leads.
- **Dirty chunk serialization round-trip:** `TypedArray` chunk buffers (`Uint8Array`/`Int8Array`) must serialize cleanly to plain JSON arrays in `exportSaveString` / `IndexedDB` and hydrate back into typed arrays in `migrateState`.

---

### Task 1: Archive v1 Sim/UI Shell & Establish v2 `src/sim/data/` Tables

**Files:**
- Modify: `src/sim/rng.ts` (keep `XorShift32` intact), `src/sim/invariantsHelpers.ts`
- Create: `src/sim/data/v2/realms.ts`, `src/sim/data/v2/surfaces.ts`, `src/sim/data/v2/skills.ts`, `src/sim/data/v2/abilities.ts`, `src/sim/data/v2/items.ts`, `src/sim/data/v2/biomes.ts`
- Test: `tests/sim/v2/data.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `TerrainId` (`0..8`), `SurfaceId` (`0..7`), `SURFACE_REACTIONS` combo table
  - `PROTO_SKILLS`, `PRACTICE_DEFS` (discoverable camp practices)
  - `ABILITIES_TABLE` (improvised mortal strikes, shove, torch spark, plus discoverable Qi/Elemental arts)
  - `ITEMS_TABLE` (forage food, materials, gear with `maxDurability`, pills, scrolls)
  - `BIOMES_TABLE` and `REALMS_V2`

- [ ] **Step 1: Write failing tests in `tests/sim/v2/data.test.ts`**

Verify `SURFACE_REACTIONS` references valid `SurfaceId`s, `ABILITIES_TABLE` covers both `'action'` and `'swift'` slots, `ITEMS_TABLE` defines durability on equipment, and `PRACTICE_DEFS` marks starter vs discoverable practices.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/v2/data.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/sim/data/v2/*.ts` read-only tables**

Create frozen flat lookup tables for realms, surfaces/reactions, *Proto23* skills & practices, abilities, items, and biomes.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/v2/data.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/data/v2/ tests/sim/v2/data.test.ts
git commit -m "feat(v2): add data-driven tables for realms, surfaces, skills, abilities, and items"
```

---

### Task 2: `32×32` `WorldChunk` Typed Arrays, Euclidean Coords & Line-of-Sight

**Files:**
- Create: `src/sim/world/chunk.ts`, `src/sim/world/los.ts`
- Test: `tests/sim/v2/chunk.test.ts`

**Interfaces:**
- Consumes: `src/sim/rng.ts`, `src/sim/data/v2/biomes.ts`, `src/sim/data/v2/surfaces.ts`
- Produces:
  - `CHUNK_SIZE = 32`, `CHUNK_TILES = 1024`
  - `worldToChunk(wx: number, wy: number): { cx: number; cy: number; lx: number; ly: number; idx: number }`
  - `WorldChunk` (`terrain`, `elevation`, `surface`, `surfaceTtl`, `qiDensity`, `visibility` typed arrays)
  - `generateChunk(worldSeed: number, cx: number, cy: number): WorldChunk`
  - `computeVisibility(chunks: Map<string, WorldChunk>, worldSeed: number, originWx: number, originWy: number, radius: number): void`

- [ ] **Step 1: Write failing tests in `tests/sim/v2/chunk.test.ts`**

Test:
1. **Review Focus — Negative coordinates:** `worldToChunk(-1, -33)` maps to `{ cx: -1, cy: -2, lx: 31, ly: 31 }`.
2. `generateChunk(42, 0, 0)` is deterministic and ensures `(0, 0)` is walkable Sanctuary Camp clearing.
3. `computeVisibility` marks origin visible (`2`) and blocks sight behind `StoneWall` (`terrain === 2`).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/v2/chunk.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `chunk.ts` and `los.ts`**

Implement hash-seeded `(worldSeed, cx, cy)` chunk generation using `XorShift32` and shadowcast/raycast LoS respecting `StoneWall` occlusion.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/v2/chunk.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/world/chunk.ts src/sim/world/los.ts tests/sim/v2/chunk.test.ts
git commit -m "feat(v2): add 32x32 TypedArray WorldChunk generator and LoS"
```

---

### Task 3: Causal Weather, Surface Reaction Matrix & Flat `EntityTable`

**Files:**
- Create: `src/sim/world/weather.ts`, `src/sim/world/surfaces.ts`, `src/sim/entities/entityTable.ts`
- Test: `tests/sim/v2/worldSystems.test.ts`

**Interfaces:**
- Consumes: `src/sim/world/chunk.ts`, `src/sim/data/v2/surfaces.ts`, `src/sim/rng.ts`
- Produces:
  - `WeatherState` (`temperatureC`, `moisture`, `windDx`, `windDy`, `kind`, `activeAnomaly`) & `stepWeather(weather, rngState)`
  - `applySurfaceReaction(chunks, worldSeed, wx, wy, incomingSurface, entities): { nextSurface: SurfaceId; burstDamage: number; affectedCoords: [number, number][] }`
  - `MAX_ENTITIES = 256`, `EntitySlot`, `EntityTable`, `createEntityTable`, `spawnEntity`, `despawnEntity`, `getEntityAt`

- [ ] **Step 1: Write failing tests in `tests/sim/v2/worldSystems.test.ts`**

Test:
1. `stepWeather` transitions realistically from `temperatureC`/`moisture` and spawns `SpiritWater` tiles on rain.
2. **Review Focus — Bounded surface reaction chains:** Applying `LightningField` onto a 6-tile connected `SpiritWater` pool arcs across all 6 tiles once without infinite recursion; `Fire + OilMiasma` triggers Detonation.
3. `EntityTable` allocates player at slot `0`, spawns/despawns entities via free-list without exceeding `MAX_ENTITIES = 256`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/v2/worldSystems.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `weather.ts`, `surfaces.ts`, and `entityTable.ts`**

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/v2/worldSystems.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/world/weather.ts src/sim/world/surfaces.ts src/sim/entities/entityTable.ts tests/sim/v2/worldSystems.test.ts
git commit -m "feat(v2): add causal weather, surface reaction matrix, and flat EntityTable"
```

---

### Task 4: `WorldState`, TigerStyle Invariants, *Proto23* Skills & Turn Engine

**Files:**
- Create: `src/sim/v2/state.ts`, `src/sim/v2/invariants.ts`, `src/sim/entities/skills.ts`, `src/sim/v2/turn.ts`
- Test: `tests/sim/v2/turn.test.ts`

**Interfaces:**
- Consumes: `chunk.ts`, `los.ts`, `surfaces.ts`, `weather.ts`, `entityTable.ts`, `src/sim/data/v2/*`
- Produces:
  - `WorldState` (`version: 2`, `worldSeed`, `rngState`, `worldTick`, `lastSavedAtMs`, `camp: { wx, wy, practiceId, discoveredPractices }`, `cultivator`, `protoSkills`, `inventory`, `entities`, `dirtyChunks`, `weather`, `chronicle`)
  - `createInitialWorldState(seed?: number): WorldState`
  - `validateWorldState(state: WorldState): void`
  - `grantSkillXp`, `getEfficiencyPct(stamina, maxStamina, famineRank)`
  - `PlayerTurnAction` & `stepTurn(state: WorldState, action: PlayerTurnAction): WorldState`

- [ ] **Step 1: Write failing tests in `tests/sim/v2/turn.test.ts`**

Test:
1. **Review Focus — Low stamina `eff%` & `0 dp` durability:** Draining stamina clamps `effPct` to `[25, 100]` and `0 dp` gear never produces `NaN` or negative damage.
2. Movement spends Stamina, increments `Walking` skill XP, updates LoS, and bump-attacks hostile entities.
3. Tactical turn economy: player can Move + use Main Action (`basic_strike` / `ember_spark` / `shove`) + Swift Action (`quick_step` / `forage`), with High Ground `+20%` damage and Knockback into `StoneWall` bonus damage.
4. Hostile entities telegraph `intent` and execute their turn on `END_TURN` / `WAIT`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/v2/turn.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `state.ts`, `invariants.ts`, `skills.ts`, and `turn.ts`**

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/v2/turn.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/v2/ src/sim/entities/skills.ts tests/sim/v2/turn.test.ts
git commit -m "feat(v2): add WorldState, Proto23 skills, invariants, and tactical turn engine"
```

---

### Task 5: Offline Living World Sim, Sanctuary Practices & `CIRPG2:` Persistence

**Files:**
- Create: `src/sim/v2/offline.ts`, `src/sim/v2/migrate.ts`
- Modify: `src/storage/indexedDb.ts`, `src/storage/exportImport.ts`
- Test: `tests/sim/v2/offlinePersistence.test.ts`

**Interfaces:**
- Consumes: `src/sim/v2/state.ts`, `src/sim/v2/invariants.ts`, `src/sim/world/weather.ts`, `src/sim/entities/entityTable.ts`
- Produces:
  - `stepWorldOffline(state: WorldState, elapsedSeconds: number): { state: WorldState; simulatedHours: number; eventsLogged: number }`
  - `migrateWorldState(raw: unknown): WorldState`
  - `saveWorldTransactional`, `loadWorldTransactional`, `exportWorldString` (`CIRPG2:`), `importWorldString`

- [ ] **Step 1: Write failing tests in `tests/sim/v2/offlinePersistence.test.ts`**

Test:
1. `stepWorldOffline` anchors player at Sanctuary camp running selected discovered practice (`Rest` / `Forage` / discovered `Qi Breathing`), shifts weather, advances `worldTick` & `ageYears`, and logs emergent Chronicle leads without inflating drop multipliers.
2. **Review Focus — Entity cap during multi-day offline sim:** Simulating 7 days offline keeps active entities `<= MAX_ENTITIES (256)` cleanly.
3. **Review Focus — Dirty chunk `TypedArray` round-trip:** Mutated chunk `surface`/`terrain` survives `exportWorldString` → `importWorldString` and `saveWorldTransactional` → `loadWorldTransactional` (with corrupted primary fallback to backup).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/sim/v2/offlinePersistence.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `offline.ts`, `migrate.ts`, and update `src/storage/*`**

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/sim/v2/offlinePersistence.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/sim/v2/offline.ts src/sim/v2/migrate.ts src/storage/ tests/sim/v2/offlinePersistence.test.ts
git commit -m "feat(v2): add offline Living World Sim and CIRPG2 chunked persistence"
```

---

### Task 6: Canvas2D World Camera, Responsive Single-Screen HUD & Cleanup

**Files:**
- Create: `src/ui/canvas/GridCanvas.tsx`, `src/ui/components/StatusBar.tsx`, `src/ui/components/ActionBar.tsx`, `src/ui/components/InspectorPane.tsx`, `src/ui/components/Drawers.tsx`, `src/ui/useWorldEngine.ts`
- Modify: `src/ui/App.tsx`
- Test: `tests/ui/v2App.test.tsx`

**Interfaces:**
- Consumes: `src/sim/v2/turn.ts`, `src/sim/v2/offline.ts`, `src/storage/indexedDb.ts`, `src/storage/exportImport.ts`
- Produces: Complete mobile/desktop single-screen Canvas2D + HUD PWA replacing the v1 menu shell.

- [ ] **Step 1: Write failing UI integration test in `tests/ui/v2App.test.tsx`**

Using `@testing-library/react` + `jsdom` + `fake-indexeddb/auto`:
1. Render `<App />`, verify `StatusBar` renders `Power Rank`, `Stamina`, `eff%`, `Age`, and `<canvas>` grid mounts cleanly.
2. Trigger `Wait / End Turn` and `Forage` / drawer switches (`Skills`, `Bag`, `Camp`, `Chronicle`) without crashing.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ui/v2App.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement Canvas2D renderer, HUD components, `useWorldEngine.ts`, and `App.tsx`**

Build DPR-aware `GridCanvas` rendering the camera window around `(player.wx, player.wy)` with terrain colors/glyphs, elevation shading, surface overlays, Fog-of-War, and enemy intent indicators; wire touch tap-to-step/target + `WASD`/Arrow/`1–4`/`Space` keyboard controls.

- [ ] **Step 4: Run full suite, typecheck, and GitHub Pages build**

Run: `npm run test && npm run typecheck && VITE_BASE_PATH=/cultivation-idle-rpg/ npm run build`
Expected: All v2 tests pass, 0 TypeScript errors, `dist/` PWA build succeeds.

- [ ] **Step 5: Commit**

```bash
git add src/ui/ tests/ui/v2App.test.tsx
git commit -m "feat(v2): build Canvas2D grid viewport and Proto23-inspired single-screen HUD"
```
