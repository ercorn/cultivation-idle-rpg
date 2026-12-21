# v3 Slice 6 — Upfront Historical Simulation, Trade Routes & Faction/NPC Worldgen Plan

> **For agentic workers:** Execute tasks inline (`executing-plans`) in a fresh branch/worktree (`feat/v3-slice6-history`) using TDD.

**Goal:** Deliver the **Dwarf Fortress + Minecraft upfront-worldgen** pillar by simulating 240 years of deterministic pre-play world history (`factions`, `tradeRoutes`, `siteScars`, `figures`, `chronicle`) directly from `MacroAtlas`, seeding upfront Notable NPCs from real historical figures, rendering trade routes / scarred sites / Chronicle of Ages in `WorldMapModal`, and projecting war/ruin scars onto tactical landmark chunks.

**Spec:** [2026-12-20-v3-unified-world-engine-design.md](../specs/2026-12-20-v3-unified-world-engine-design.md)

## Tasks
1. **Upfront Historical Simulator:** `src/sim/v3/historySim.ts`, `tests/sim/v3/historySim.test.ts`.
2. **History → NPC & World Map Wiring:** `src/sim/v3/worldBridge.ts`, `src/sim/v3/npcs.ts`, `src/ui/components/WorldMapModal.tsx`, `tests/sim/v3/slice6HistoryIntegration.test.ts`.
3. **Scarred Landmark Projection:** `src/sim/v3/landmarks.ts`, `src/sim/v2/turn.ts`, `tests/sim/v3/slice6HistoryIntegration.test.ts`.
