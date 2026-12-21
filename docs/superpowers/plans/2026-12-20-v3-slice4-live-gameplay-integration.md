# v3 Slice 4 — Live Gameplay Integration Implementation Plan

> **For agentic workers:** Execute tasks inline (`executing-plans`) in a fresh branch/worktree (`feat/v3-slice4-live-world`) using TDD (write failing test → verify fail → implement minimal code → verify pass → commit).

**Goal:** Connect the v3 kernel, planes, Macro World Atlas, living ecology, and story arcs directly into live gameplay: plane-aware movement/combat/rendering/Qi scaling, live ecology chunk streaming bridged to the Macro Atlas, organic online/offline world arc auto-spawning, and interactive arc/NPC overlays on `WorldMapModal`.

**Spec:** [2026-12-20-v3-unified-world-engine-design.md](../specs/2026-12-20-v3-unified-world-engine-design.md)

## Tasks
1. **Plane-Aware Gameplay & Rendering:** `src/sim/world/chunk.ts`, `src/sim/v2/turn.ts`, `src/ui/canvas/GridCanvas.tsx`, `tests/sim/v3/slice4PlanesGameplay.test.ts`.
2. **Live Ecology Chunk Streaming & Macro-Atlas Bridge:** `src/sim/v3/worldBridge.ts`, `src/sim/v2/turn.ts`, `tests/sim/v3/slice4EcologyBridge.test.ts`.
3. **Organic World Arc Auto-Spawning:** `src/sim/v3/arcs.ts`, `src/sim/v2/offline.ts`, `src/sim/v2/turn.ts`, `tests/sim/v3/slice4AutoArcs.test.ts`.
4. **Interactive World Map Overlays & HUD Polish:** `src/ui/components/WorldMapModal.tsx`, `src/ui/components/Drawers.tsx`, `tests/ui/v3WorldMap.test.tsx`.
