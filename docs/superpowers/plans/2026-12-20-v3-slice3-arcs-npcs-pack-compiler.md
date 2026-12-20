# v3 Slice 3 — Emergent Story-Archetype Engine, Tiered NPCs & `$0` Content Pack Compiler Implementation Plan

> **For agentic workers:** Execute tasks inline (`executing-plans`) in a fresh branch/worktree (`feat/v3-slice3-living-world`) using TDD (write failing test → verify fail → implement minimal code → verify pass → commit).

**Goal:** Implement the emergent `EventArcDef` story-archetype engine (8 originalized archetypes progressing offline), Tier 1 & Tier 2 programmatic NPCs with bounded memory graphs and deterministic dialogue, and a strictly `$0` extra-spend deterministic `compile_pack.py` CLI + runtime TS pack loader — wired cleanly into `WorldState`, offline simulation, `turn.ts`, and `Drawers.tsx`.

**Architecture:** Additive pure-TypeScript simulation modules under `src/sim/v3/` and `src/sim/data/v3/`, paired with a pure-Python deterministic compiler under `tools/lore-ingest/lore_ingest/compile_pack.py` (zero paid APIs, zero local Ollama). Backward-compatible with existing `CIRPG2:` saves.

**Tech Stack:** TypeScript 5, Vitest, React 19, Python 3.12+ / pytest.

**Spec:** [2026-12-20-v3-unified-world-engine-design.md](../specs/2026-12-20-v3-unified-world-engine-design.md)

---

## Global Constraints
- Pure deterministic `src/sim/`: zero `Math.random()`, `Date.now()`, DOM, or React imports.
- Strictly `$0` extra spend: zero paid external APIs and zero local Ollama dependencies.
- Bounded memory: `MAX_ACTIVE_ARCS = 12`, `MAX_NOTABLE_NPCS = 24`, `MAX_NPC_MEMORIES = 16`.
- Originalized naming only; `compile_pack.py` fails fast if any blocked copyrighted term survives scrubbing.
- Backward-compatible `CIRPG2:` saves with strict per-entry validation in `invariants.ts` and `migrate.ts`.

## Review Focus
1. Offline arc progression & expiration without player intervention.
2. Bounded NPC memory graphs, clamped `favor`/`grudge`, and deterministic replies.
3. `$0` `compile_pack.py` name-scrubbing enforcement and normalized `0.0–10.0` power tiers.
4. Strict `ActiveArcInstance` and `NotableNpc` validation in `invariants.ts` and `migrate.ts`.
5. No `stepTurn`/saves inside React `setState` updaters and zero regressions across existing 102 tests.

## Tasks
1. **Task 1 — Emergent Story-Archetype Engine:** `src/sim/data/v3/arcs.ts`, `src/sim/v3/arcs.ts`, `tests/sim/v3/arcs.test.ts`.
2. **Task 2 — Tier 1 & Tier 2 Programmatic NPCs:** `src/sim/v3/npcs.ts`, `tests/sim/v3/npcs.test.ts`.
3. **Task 3 — `$0` Content Pack Compiler & TS Loader:** `tools/lore-ingest/lore_ingest/compile_pack.py`, `cli.py`, `test_compile_pack.py`, `src/sim/v3/packLoader.ts`, `tests/sim/v3/packLoader.test.ts`.
4. **Task 4 — `WorldState`, Offline Sim, `turn.ts` & HUD Integration:** `state.ts`, `invariants.ts`, `migrate.ts`, `offline.ts`, `turn.ts`, `Drawers.tsx`, `tests/sim/v3/slice3Integration.test.ts`.
