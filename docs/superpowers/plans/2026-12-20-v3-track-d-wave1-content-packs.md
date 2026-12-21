# v3 Track D — `$0` Content Pack Wave 1 Implementation Plan

> **For agentic workers:** Execute tasks inline (`executing-plans`) in a fresh branch/worktree (`feat/v3-track-d-wave1`) using TDD.

**Goal:** Compile 36 originalized multi-tradition abilities and 12 originalized monster/beast species inspired by all 11 local novels via `lore-ingest compile-pack` (`$0` extra spend, strict blocked-term copyright guard), load them via `packLoader.ts` with zero changes to `turn.ts` or `GridCanvas.tsx`, and filter them cleanly by tradition in `ActionBar.tsx` and `Drawers.tsx`.

**Spec:** [2026-12-20-v3-unified-world-engine-design.md](../specs/2026-12-20-v3-unified-world-engine-design.md)

## Tasks
1. **Blocked-Term Guard & Wave 1 Compilation:** `tools/lore-ingest/rules/wave1_blocked_terms.json`, `compile_pack.py` monster field preservation, `src/sim/data/v3/packs/wave1/{abilities,monsters,paths,arcs,manifest}.json`.
2. **Runtime Pack Loading:** `validateMonsterPack()` in `src/sim/v3/packLoader.ts`, load Wave 1 packs into `ABILITIES_V3` (42 total) and `SPECIES_V3` (20 total), verify in `tests/sim/v3/wave1Pack.test.ts`.
3. **Tradition-Filtered HUD:** Compact active-path filtering in `ActionBar.tsx` and `Drawers.tsx`.
