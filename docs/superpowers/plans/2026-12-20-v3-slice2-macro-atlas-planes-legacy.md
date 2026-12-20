# v3 Slice 2 — Macro World Atlas, Upper Planes, Ecology & Multi-Lifetime Legacy Implementation Plan

> **For agentic workers:** Execute tasks inline (`executing-plans`) in a fresh branch/worktree (`feat/v3-slice2-world`) using TDD (write failing test → verify fail → implement minimal code → verify pass → commit). Do **not** begin implementation until the user approves this plan.

**Goal:** Build the `256×256` 4-pass deterministic Macro World Atlas (32,768×32,768 continuous Super-Continent validated against the 11-Book Litmus Test), add 5 shared Upper Planes (`planeId` `0..4`) reusing the existing `32×32` chunk engine, introduce biome-scaled living ecology (`SpeciesDef` + `spawnEcologyForChunk()`), and wire up the persistent Multi-Lifetime Legacy loop plus a zoomable `256×256` World Map modal.

**Architecture:** Pure, deterministic `TypedArray` Macro Atlas generated strictly from `worldSeed` (~2 MB in RAM, never serialized). Upper planes reuse `WorldChunk` with backward-compatible keys (`'cx,cy'` for `planeId = 0`, `'p<id>:cx,cy'` for `planeId > 0`). Reincarnation resets only the mortal cultivator while preserving `worldSeed`, mutated `chunks`, `dirtyChunkKeys`, and a bounded `legacyArchive` (`<= 32` past lives).

**Tech Stack:** TypeScript 5, Vitest, React 19 + HTML5 Canvas2D (World Map modal), existing `src/sim/rng.ts`, `src/sim/world/chunk.ts`, `src/sim/entities/entityTable.ts`.

**Spec:** [2026-12-20-v3-unified-world-engine-design.md](../specs/2026-12-20-v3-unified-world-engine-design.md)  
**Backlog:** [worldgen-and-systems-backlog.md](../../notes/worldgen-and-systems-backlog.md)

---

## Global Constraints

- **Pure deterministic `src/sim/`:** Zero `Math.random()`, `Date.now()`, DOM, or React imports in `src/sim/v3/` or `src/sim/data/v3/`.
- **Flat `TypedArray` Macro Atlas:** Never serialize the `256×256` atlas into saves; derive it deterministically from `worldSeed`.
- **Copy-on-write state:** Never mutate `WorldChunk` buffers or `EntityTable` slots in place.
- **Bounded capacity:** Respect `MAX_ENTITIES = 256` and `MAX_LEGACY_ARCHIVE = 32`.
- **Backward-compatible `CIRPG2:` saves:** `planeId === 0` retains `'cx,cy'` chunk keys; new Slice 2 fields default cleanly inside `migrateWorldState()`.
- **Originalized naming only & `$0` extra spend.**

## Review Focus (Critical Edge Cases)

1. **Macro Atlas determinism & performance:** Generating a `256×256` atlas must finish well under `500ms` in Node/Vitest, produce byte-identical arrays for the same `worldSeed`, and pass `verifyLitmusTest(atlas)` across multiple distinct seeds.
2. **Upper Plane key compatibility:** `chunkKey(cx, cy, 0)` must return `'cx,cy'`; `chunkKey(cx, cy, p)` for `p > 0` must return `'p<p>:cx,cy'` so Mortal and Upper Plane chunks never collide or overwrite each other.
3. **Ecology spawning bounds & purity:** `spawnEcologyForChunk()` must respect `MAX_ENTITIES = 256`, tile walkability, and occupancy without mutating the caller's `EntityTable`.
4. **Multi-lifetime reincarnation invariants:** Reincarnating must preserve `worldSeed`, `chunks`, `dirtyChunkKeys`, `camp`, and bounded `legacyArchive` (`<= 32`), reset mortal cultivator stats safely (HP/Qi/Stamina/Age/Realm/Instability/PathStages), and pass `validateWorldState()`.
5. **World Map UI purity:** `WorldMapModal.tsx` must render from a memoized `generateMacroAtlas(world.worldSeed)` with zero simulation calls or saves inside React `setState` updaters.

---

## Task 1: `256×256` 4-Pass Macro World Atlas & 11-Book Litmus Test

**Files:**
- Create: `src/sim/v3/macroAtlas.ts`
- Create: `tests/sim/v3/macroAtlas.test.ts`

**Interfaces & Scope:**
- Constants: `MACRO_SIZE = 256`, `MACRO_CELLS = 65536`, `CHUNKS_PER_MACRO = 4` (`128×128` tiles per macro cell → `32,768×32,768` continuous Super-Continent).
- `MacroAtlas` backed by flat `TypedArray`s:
  - `elevation: Int8Array` (continental plates, uplift ridges, ocean basins)
  - `temperature: Int8Array` (latitude + elevation lapse rate)
  - `moisture: Uint8Array` (prevailing wind + orographic rain shadow)
  - `river: Uint8Array` (downhill river flow / lakes)
  - `biome: Uint8Array` (mapped biome enum covering plains, forests, marshes, deserts, tundra, volcanic peaks, oceans, archipelagos)
  - `qiField: Uint8Array` (Spirit Vein fault lines)
  - `arcaneField: Uint8Array` (Arcane Ley nodes)
  - `eldritchField: Uint8Array` (Eldritch Fog coastlines)
  - `astralField: Uint8Array` (high-altitude Astral Resonance plateaus)
  - `sites: MacroSite[]` (seeded by **Pass 4 — Pre-Play Historical Sim ("Legends" Pass)**: Sects, Magus Academies, Arcane Cities, Churches, Berserker Tribes, Ancient Ruins, Forbidden Zones, Planar Rifts, Port Metropolises).
- `generateMacroAtlas(worldSeed: number): MacroAtlas` — 4 deterministic passes:
  1. **Pass 1:** Voronoi tectonic plates + uplift ridges + coastal archipelagos.
  2. **Pass 2:** Latitude temperature + prevailing winds + rain shadows + downhill river discharge.
  3. **Pass 3:** Metaphysical fields (`qiField`, `arcaneField`, `eldritchField`, `astralField`).
  4. **Pass 4:** Deterministic macro-history placing sites and recording short world-legend summaries.
- `verifyLitmusTest(atlas: MacroAtlas): { passed: boolean; checks: Record<string, boolean>; missing: string[] }` — checks spatial/systemic prerequisites representing all 11 reference books (mountain sects, river-linked strongholds, beast frontiers, dark academy marshes, volcanic/tundra tribal expanses, arcane city/library hubs, astral plateaus, fog-shrouded port coastlines, ancient ruins, planar rifts, ocean archipelagos).

**TDD Steps:**
1. Write `tests/sim/v3/macroAtlas.test.ts` testing determinism (identical arrays for same seed, distinct for different seed), `< 500ms` generation time, valid value bounds, and `verifyLitmusTest(atlas).passed === true` across 3 different seeds.
2. Run `npx vitest run tests/sim/v3/macroAtlas.test.ts` → expect FAIL.
3. Implement `src/sim/v3/macroAtlas.ts`.
4. Run `npx vitest run tests/sim/v3/macroAtlas.test.ts` → expect PASS.
5. Commit: `feat(v3): add 256x256 4-pass Macro World Atlas and 11-Book Litmus Test`.

---

## Task 2: Five Shared Upper Planes (`planeId` `0..4`) & Backward-Compatible Chunk Keys

**Files:**
- Create: `src/sim/v3/planes.ts`
- Modify: `src/sim/world/chunk.ts`
- Create: `tests/sim/v3/planes.test.ts`

**Interfaces & Scope:**
- `PlaneId`: `0 | 1 | 2 | 3 | 4`
- `PLANE_DEFS`:
  - `0`: Mortal Super-Continent (`qiMult: 1.0`, `hazardLevel: 0`, `minRecommendedTier: 0.0`)
  - `1`: Spirit World (`qiMult: 1.8`, `hazardLevel: 2`, `minRecommendedTier: 2.0`)
  - `2`: Astral River (`qiMult: 2.2`, `hazardLevel: 3`, `minRecommendedTier: 3.0`)
  - `3`: Starry Sky (`qiMult: 2.8`, `hazardLevel: 4`, `minRecommendedTier: 5.0`)
  - `4`: Immortal / Dao Realms (`qiMult: 4.0`, `hazardLevel: 5`, `minRecommendedTier: 7.0`)
- `worldToMacroCell(wx: number, wy: number): { mx: number; my: number; idx: number }` (clamped/wrapped safely into `[0, MACRO_SIZE - 1]`).
- Update `chunkKey(cx: number, cy: number, planeId = 0): string` in `src/sim/world/chunk.ts` to return `'cx,cy'` when `planeId === 0` and `'p<planeId>:cx,cy'` when `planeId > 0`.

**TDD Steps:**
1. Write `tests/sim/v3/planes.test.ts` verifying all 5 `PLANE_DEFS`, `worldToMacroCell` clamping/bounds, and `chunkKey` backward compatibility (`planeId = 0` vs `1..4`) with zero collision.
2. Run `npx vitest run tests/sim/v3/planes.test.ts` → expect FAIL.
3. Implement `src/sim/v3/planes.ts` and update `chunkKey` in `src/sim/world/chunk.ts`.
4. Run `npx vitest run tests/sim/v3/planes.test.ts` → expect PASS.
5. Commit: `feat(v3): add 5 shared upper planes and plane-scoped chunk keys`.

---

## Task 3: Living Biome Ecology (`SpeciesDef` & `spawnEcologyForChunk`)

**Files:**
- Create: `src/sim/data/v3/ecology.ts`
- Create: `src/sim/v3/ecology.ts`
- Create: `tests/sim/v3/ecology.test.ts`

**Interfaces & Scope:**
- `EcologyRole`: `'passive_fauna' | 'predator' | 'bloodline_beast' | 'faction_patrol'`.
- `SpeciesDef`: `{ id, name, role, biomes, minTier, maxTier, hp, atk, def, speed, faction }`.
- Seed 8+ originalized species across all 4 roles and biomes in `src/sim/data/v3/ecology.ts` (e.g., *Spirit Hare*, *Mist Stag*, *Gorge Jackal*, *Ruins Stalker*, *Crimson Wyrmling*, *Frost Phoenix Hatchling*, *Sect Outer Patrol*, *Abyssal Fog Hound*).
- `spawnEcologyForChunk(table, chunk, worldSeed, cx, cy, regionTier, maxSpawns = 3): EntityTable`:
  - Deterministic from `(worldSeed, cx, cy)`.
  - Picks walkable, unoccupied tiles inside the chunk.
  - Respects `MAX_ENTITIES = 256` gracefully and never mutates the caller's `EntityTable`.

**TDD Steps:**
1. Write `tests/sim/v3/ecology.test.ts` testing determinism, biome/tier filtering, walkability/occupancy checks, COW immutability, and `MAX_ENTITIES = 256` cap.
2. Run `npx vitest run tests/sim/v3/ecology.test.ts` → expect FAIL.
3. Implement `src/sim/data/v3/ecology.ts` and `src/sim/v3/ecology.ts`.
4. Run `npx vitest run tests/sim/v3/ecology.test.ts` → expect PASS.
5. Commit: `feat(v3): add biome-scaled living ecology roster and spawner`.

---

## Task 4: Multi-Lifetime Legacy Loop, `SHIFT_PLANE`, & World Map Modal

**Files:**
- Create: `src/sim/v3/legacy.ts`
- Modify: `src/sim/v2/state.ts`
- Modify: `src/sim/v2/invariants.ts`
- Modify: `src/sim/v2/migrate.ts`
- Modify: `src/sim/v2/turn.ts`
- Create: `src/ui/components/WorldMapModal.tsx`
- Modify: `src/ui/components/Drawers.tsx`
- Create: `tests/sim/v3/slice2Integration.test.ts`

**Interfaces & Scope:**
- `MAX_LEGACY_ARCHIVE = 32`.
- `LegacyRecord`: `{ generation: number; peakTier: number; ageYears: number; causeOfDeath: string; finalWx: number; finalWy: number; primaryPath: string }`.
- Add to `WorldState` (defaulted safely in `createInitialWorldState` & `migrateWorldState`):
  - `currentPlane: PlaneId` (default `0`)
  - `generation: number` (default `1`)
  - `legacyArchive: LegacyRecord[]` (default `[]`)
- Validate all 3 fields in `src/sim/v2/invariants.ts`.
- `reincarnateIntoNextLifetime(state: WorldState, causeOfDeath: string): WorldState` in `src/sim/v3/legacy.ts`:
  - Archives the fallen life into `legacyArchive` (capped at `MAX_LEGACY_ARCHIVE = 32`, dropping oldest).
  - Increments `generation`, keeps `worldSeed`, `chunks`, `dirtyChunkKeys`, and `camp`.
  - Resets mortal cultivator stats (age `16`, lifespan `100`, realm `0`, instability `0`, HP/Qi/Stamina full, `activePaths: ['orthodox_qi']`, `pathStages: { orthodox_qi: 0 }`, `currentPlane: 0`) at `camp` coordinates.
- Add 2 turn actions in `src/sim/v2/turn.ts`:
  - `SHIFT_PLANE` (`planeId: PlaneId`) — switches `currentPlane`, spawns/ensures target chunk with `chunkKey(cx, cy, planeId)`, logs chronicle entry.
  - `TRIGGER_REINCARNATION` (`causeOfDeath: string`) — calls `reincarnateIntoNextLifetime()`.
- Create `src/ui/components/WorldMapModal.tsx`: renders the memoized `256×256` Macro Atlas onto a `<canvas>` with terrain/biome colors, rivers, site markers, player marker, and a layer toggle (`Biomes` / `Qi` / `Arcane` / `Eldritch` / `Astral`). Wire a button to open it from `Drawers.tsx` alongside compact Plane selector buttons (`SHIFT_PLANE`) and generation/legacy display.

**TDD Steps:**
1. Write `tests/sim/v3/slice2Integration.test.ts` covering:
   - Legacy `CIRPG2:` saves missing `currentPlane`, `generation`, `legacyArchive` migrate cleanly.
   - `SHIFT_PLANE` moves between Mortal (`0`) and Upper Planes (`1..4`) without clobbering Mortal chunks.
   - `TRIGGER_REINCARNATION` increments `generation`, caps `legacyArchive` at `32`, preserves `chunks` & `dirtyChunkKeys`, and passes `validateWorldState()`.
   - Full `serializeWorldState()` → `migrateWorldState()` round-trip.
2. Run `npx vitest run tests/sim/v3/slice2Integration.test.ts` → expect FAIL.
3. Implement `legacy.ts`, wire `state.ts`, `invariants.ts`, `migrate.ts`, `turn.ts`, `WorldMapModal.tsx`, and `Drawers.tsx`.
4. Run full verification:
   - `npm run test`
   - `npm run typecheck`
   - `VITE_BASE_PATH=/cultivation-idle-rpg/ npm run build`
   - `cd tools/lore-ingest && uv run pytest -v`
5. Commit: `feat(v3): integrate planes, legacy reincarnation, and World Map modal`.
