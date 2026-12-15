# Nine Heavens — Cultivation Idle RPG

A long-form Chinese Xianxia & eldritch-progression idle RPG built as a mobile-first, offline-capable PWA with a pure deterministic TypeScript simulation core.

## Live & Local Links

- **Live Game (GitHub Pages):** https://ercorn.github.io/cultivation-idle-rpg/
- **Local Dev Preview:** `http://localhost:5173/` (`npm run dev`) or `http://localhost:4173/` (`npm run preview`)

## Design & Reference Docs

- [Novel Reference Notes (11 Novels)](docs/notes/cultivation-novels-reference.md)
- [Design Specification](docs/superpowers/specs/2026-12-05-cultivation-idle-rpg-design.md)
- [Phase 1 Implementation Plan](docs/superpowers/plans/2026-12-05-phase1-core-spine.md)

## Commands

```bash
npm run dev        # Start local dev server
npm run test       # Run Vitest simulation, persistence, and UI tests
npm run typecheck  # Strict TypeScript check
npm run build      # Typecheck + production Vite PWA build (outputs to dist/)
npm run preview    # Preview production build locally
```
