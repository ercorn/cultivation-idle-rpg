# Nine Heavens — Cultivation Idle RPG

A long-form Chinese Xianxia & eldritch-progression idle RPG built as a mobile-first, offline-capable PWA with a pure deterministic TypeScript simulation core.

## Live & Local Links

- **Cloudflare Workers URL (once deployed & Access-locked):** https://cultivation-idle-rpg.ercorn.workers.dev
- **Local Dev Preview:** `http://localhost:5173/` (`npm run dev`) or `http://localhost:4173/` (`npx vite preview`)

## Design & Reference Docs

- [Novel Reference Notes (11 Novels)](docs/notes/cultivation-novels-reference.md)
- [Design Specification](docs/superpowers/specs/2026-12-05-cultivation-idle-rpg-design.md)
- [Phase 1 Implementation Plan](docs/superpowers/plans/2026-12-05-phase1-core-spine.md)

## Commands

```bash
npm run dev        # Start local dev server
npm run test       # Run Vitest simulation, persistence, and UI tests
npm run typecheck  # Strict TypeScript check
npm run build      # Typecheck + production Vite PWA + Cloudflare Workers assets build
npm run deploy     # Deploy to Cloudflare Workers (after `cf auth login`)
```

## Deploying Privately to Cloudflare Workers (Owner-Only)

Your Cloudflare Workers subdomain (`ercorn.workers.dev`) and `cloudflare.config.ts` are already configured. Before your first deploy:

1. **Enable Cloudflare Zero Trust Access (Free):** Open the [Cloudflare Dashboard](https://dash.cloudflare.com/046e02b952fb51d29ec0ea0d4b26ed64) → **Zero Trust** → click **Enable Access** (Free plan).
2. **Authenticate `cf` CLI & Deploy:**
   ```bash
   npx cf auth login
   npm run deploy
   ```
3. **Lock to Your Email Only:** In **Workers & Pages → `cultivation-idle-rpg` → Settings → Domains & Routes** (or Zero Trust Access Applications), enable Cloudflare Access allowing only your email (`rctexvn@gmail.com`) via one-time PIN (or ask the agent to create the reusable Access policy & app via the Cloudflare MCP once Access is enabled).
