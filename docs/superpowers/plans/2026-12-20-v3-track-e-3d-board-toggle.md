# v3 Track E — Low-Poly 3D Three.js Diorama Board Toggle Plan

> **For agentic workers:** Execute tasks inline (`executing-plans`) in a fresh branch/worktree (`feat/v3-track-e-3d-board`).

**Goal:** Add an optional, code-split **Three.js `InstancedMesh` low-poly 3D diorama board** (`GridCanvas3D.tsx`) toggled seamlessly alongside the existing 2.5D Canvas2D board (`2.5D / 3D`) in `App.tsx`, with **zero changes to `src/sim/`**, graceful WebGL fallback, and full GPU resource disposal.

**Backlog:** [worldgen-and-systems-backlog.md](../../notes/worldgen-and-systems-backlog.md) (Track E)

## Tasks
1. **Instanced 3D Board:** `src/ui/canvas/GridCanvas3D.tsx` (orthographic tilted camera, instanced terrain columns, low-poly trees/crystals/altars, surface plates, entities, Notable NPCs, raycaster picking, WebGL fallback, full disposal).
2. **Code-Split Toggle & Tests:** Lazy-loaded `2.5D / 3D` toggle in `src/ui/App.tsx`, `tests/ui/v3Board3DToggle.test.tsx`.
