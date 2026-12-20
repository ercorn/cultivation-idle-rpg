# Cultivation Idle RPG — Workspace Guidelines

## Simulation & State Architecture (`src/sim/`)
- Keep `src/sim/` 100% pure and deterministic: **no** React, DOM, `Math.random`, `Date.now`, or browser storage imports. Use the embedded `XorShift32` RNG in `src/sim/rng.ts`.
- Follow Handmade / Ryan Fleury / TigerStyle data-oriented design: flat `TypedArray` chunk buffers, fixed-slot `EntityTable` (`MAX_ENTITIES = 256`), and explicit `validateWorldState` invariants.
- **Copy-on-write immutability:** `stepTurn` and `stepWorldOffline` must clone `chunks` (`cloneChunksMap`) rather than mutating input `TypedArray`s in place. Never invoke `stepTurn` or IndexedDB saves inside a React `setState(prev => ...)` updater (React 19 `<StrictMode>` double-invokes updaters).
- Keep `src/sim/data/v2/*` cleanly decoupled so content can be replaced or rebalanced as novel reconciliation progresses.

## Novel Corpus & Copyright Hygiene (`.lore-local/`, `tools/lore-ingest/`)
- **Never commit raw novels, SQLite databases, dossiers, or verbatim book passages.** Everything under `.lore-local/` must remain `.gitignore`d.
- Keep `tools/lore-ingest/` deterministic-first (Python + `uv` + SQLite WAL/FTS5 triggers). Do not use `INSERT OR REPLACE` on `paragraphs` or per-book `VALUES('rebuild')`.
- Use `lore-ingest` surgical queries instead of reading raw EPUBs directly into context.

## Persistence & PWA Deploys
- Always guard offline catch-up with `loaded.lastSavedAtMs > 0` so a brand-new player never triggers 168h of phantom offline simulation.
- Keep `controllerchange` auto-reload in `src/main.tsx` so GitHub Pages deploys replace cached Service Workers cleanly.
- Standardize verification before pushing `main`:
  - Game: `npm run test && npm run typecheck && VITE_BASE_PATH=/cultivation-idle-rpg/ npm run build`
  - Lore pipeline: `cd tools/lore-ingest && uv run pytest -v`
