# v3 Slice 5 — Playable Loop, Tactical Landmarks & Canvas/Mobile UX Plan

> **For agentic workers:** Execute tasks inline (`executing-plans`) in a fresh branch/worktree (`feat/v3-slice5-playable`) using TDD (write failing test → verify fail → implement minimal code → verify pass → commit). Do **not** begin implementation until the user approves this plan.

**Goal:** Turn the completed v3 engine into a genuinely playable desktop & mobile experience by projecting the **upfront-generated** Macro World Atlas biomes, rivers, and historical sites directly onto `32×32` tactical chunks, putting v3 abilities onto tap-to-target canvas controls, placing upfront-seeded Notable NPCs physically on the grid, and displaying live Macro Region feedback.

**Architecture Note — Upfront Worldgen ("Dwarf Fortress + Minecraft" Model):**  
All Macro geography, major sites, factions, and Notable NPCs are generated and simulated forward **upfront** from `worldSeed` before turn 1. Tactical `32×32` chunks are deterministic *projections* of that already-existing Macro World when the player walks near them — not invented on the fly.

**Tech Stack:** TypeScript 5, Vitest, React 19 + Canvas2D.

**Spec:** [2026-12-20-v3-unified-world-engine-design.md](../specs/2026-12-20-v3-unified-world-engine-design.md)  
**Backlog:** [worldgen-and-systems-backlog.md](../../notes/worldgen-and-systems-backlog.md)

---

## Global Constraints
- Pure deterministic `src/sim/` with zero `Math.random()`, `Date.now()`, DOM, or React imports.
- Copy-on-write `WorldChunk`s and `EntityTable` slots; zero `stepTurn`/saves inside React `setState` updaters.
- Keep `generateChunk(worldSeed, cx, cy, 0)` compatible with the `(0, 0)` Sanctuary clearing and existing tests.
- Originalized names only & `$0` extra spend.

## Tasks
1. **Macro-to-Tactical Chunk Projection & Procedural Landmarks**
   - Create: `src/sim/v3/landmarks.ts`, `tests/sim/v3/landmarks.test.ts`
   - Modify: `src/sim/world/chunk.ts`
   - Deterministically stamp Macro Atlas biomes, river channels, and upfront `MacroSite` footprints (`sect` courtyards, `magus_academy` halls, `arcane_city` stone grids, `ancient_ruin` vaults, `port_metropolis` piers, `astral_plateau` altars) onto `32×32` chunks when projected.
2. **Canvas Tap-to-Target v3 Abilities & ActionBar Integration**
   - Modify: `src/ui/components/ActionBar.tsx`, `src/ui/canvas/GridCanvas.tsx`, `src/ui/App.tsx`
   - Create: `tests/ui/v3ActionTargeting.test.tsx`
   - Support arming `v3:<abilityId>` abilities directly from `ActionBar.tsx`, highlight valid range tiles on `GridCanvas.tsx`, and dispatch `CAST_V3_ABILITY` on tap/click (mobile & desktop).
3. **Physical Notable NPCs on the Grid & InspectorPane Interaction**
   - Modify: `src/sim/v3/npcs.ts`, `src/sim/v2/state.ts`, `src/ui/canvas/GridCanvas.tsx`, `src/ui/components/InspectorPane.tsx`
   - Create: `tests/sim/v3/npcBoardPresence.test.ts`
   - Place upfront-seeded Notable NPCs at deterministic walkable tactical coords near camp/sites, render distinct NPC markers on `GridCanvas.tsx`, and expose `Greet`/`Gift`/`Trade`/`Spar` controls in `InspectorPane.tsx` when tapping an NPC tile.
4. **Region Banner & Mobile Playability Polish**
   - Modify: `src/ui/components/StatusBar.tsx`, `src/ui/components/InspectorPane.tsx`, `tests/ui/v2App.test.tsx`
   - Show current Macro Region biome and nearest upfront-generated landmark/distance so exploring the Super-Continent gives clear spatial context.
