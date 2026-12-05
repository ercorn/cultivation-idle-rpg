# Nine Heavens — Cultivation Idle RPG

A long-form Chinese Xianxia & eldritch-progression idle RPG built as a mobile-first, offline-capable PWA with a pure deterministic TypeScript simulation core.

## Live & Local Links

- **Cloudflare Workers URL (password-gated):** https://cultivation-idle-rpg.ercorn.workers.dev
- **Local Dev Preview:** `http://localhost:5173/` (`npm run dev` / `npx cf dev`) or `http://localhost:4173/` (`npx vite preview`)

## Design & Reference Docs

- [Novel Reference Notes (11 Novels)](docs/notes/cultivation-novels-reference.md)
- [Design Specification](docs/superpowers/specs/2026-12-05-cultivation-idle-rpg-design.md)
- [Phase 1 Implementation Plan](docs/superpowers/plans/2026-12-05-phase1-core-spine.md)

## Commands

```bash
npm run dev        # Start local dev server
npm run test       # Run Vitest simulation, persistence, Worker gate, and UI tests
npm run typecheck  # Strict TypeScript check
npm run build      # Typecheck + production Vite PWA + Worker build
npm run deploy     # Deploy Worker + static assets to Cloudflare (after `cf auth login`)
```

## Deploying Privately on Cloudflare Workers Free (Built-In Password Gate)

No Zero Trust plan or card is required. [worker/index.ts](worker/index.ts) runs ahead of all static assets (`runWorkerFirst: true`) and enforces a constant-time SHA-256 + signed `HttpOnly` cookie password gate (`GATE_PASSWORD`). Unconfigured deployments fail closed (`503`).

1. **Authenticate `cf` CLI & Deploy:**
   ```bash
   npx cf auth login
   npm run deploy
   ```
2. **Set Your Passphrase Secret:**
   ```bash
   npx wrangler secret put GATE_PASSWORD --name cultivation-idle-rpg
   ```
   *(Or for local `cf dev`, copy `.dev.vars.example` to `.dev.vars` and set `GATE_PASSWORD`.)*
