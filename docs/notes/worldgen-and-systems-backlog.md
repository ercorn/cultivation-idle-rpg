# Worldgen, Ecosystem, NPC & Extraction Research Backlog

**Date:** 2026-12-20  
**Companion Spec:** [2026-12-20-v3-unified-world-engine-design.md](../superpowers/specs/2026-12-20-v3-unified-world-engine-design.md)

This backlog tracks deeper research spikes to run before locking in Slices 2 and 3 of the v3 Unified World Engine.

---

## Track A — Semi-Realistic Worldgen & Procedural History
- [ ] **Plate Tectonics & Uplift:** Research lightweight deterministic plate simulation (Voronoi plates, convergent subduction ridges, divergent rifts, island arcs) fast enough to generate a `256×256` Macro Atlas in `< 2s` in TypeScript.
- [ ] **Climate, Rain Shadows & Hydrology:** Study Amit Patel's mapgen2/mapgen4 methodology (prevailing wind moisture transport, orographic rain shadows, priority-flood depression filling, downhill river discharge & lakes).
- [ ] **Pre-Play Historical Simulation ("Legends" Pass):** Study *Dwarf Fortress* worldgen (site founding, trade routes, wars, ruins, monster lairs, lineage trees, artifact creation) adapted to Xianxia/Arcane/Eldritch factions.
- [ ] **Settlement & Landmark Grammar:** Procedural layouts for Sects (mountain peaks + outer/inner rings), Magus Academies, Arcane Cities, Churches, and Berserker Tribal Camps stamped deterministically onto `32×32` chunks.

---

## Track B — The 11-Book Worldgen Litmus Test
Our generated Super-Continent + Upper Planes does **not** copy book names or plots, but must plausibly support *every* novel's spatial & systemic requirements:

- [ ] *ISSTH*: Mortal starting mountains, multi-tier rival Sects, Pill/Alchemy valleys, vast continental Domains, Secret Realms, Sea/Archipelago regions, Upper Dao/Starry Sky access.
- [ ] *AWE*: River-linked rival Sects (North/South banks), Alchemy-centric strongholds, massive Wilds/Beast frontiers, Heavenspan-scale continental river system.
- [ ] *NTTS*: Remote mortal villages, Spirit Vein mining towns, Demon/Beast territories with True Spirit bloodline ruins, outer ocean islands.
- [ ] *WMW*: Acolyte Academies in dark forests/marshes, underground subterranean caverns/ruins, Bloodline warlock enclaves, planar rifts to higher-energy worlds.
- [ ] *PoTT*: Harsh snowy/volcanic tribal expanses, Berserker Totem altars, distant warring sky/moon factions.
- [ ] *SotR*: Multi-kingdom mortal realms, Pill/Spirit Dao trade capitals, layered Secret Realms & heavenly phenomenon peaks.
- [ ] *Sr (Spirit Realm)*: Multi-race borderlands (human, abyssal, spirit), forging/artifact hubs, ancient battleground ruins.
- [ ] *ToMA*: Dense feudal/renaissance cities, Arcane Congress/Tower hubs, Library/Research institutions, Church-vs-Arcane ideological border regions.
- [ ] *LoAR*: Starry Sky astral portals, ancient fortress plains, multi-domain frontier zones.
- [ ] *AGM*: High-altitude Astral plateaus connecting to the *Astral River* (`planeId = 2`), Imperial examination cities, constellation monuments.
- [ ] *LoTM*: Gaslight port metropolises, fog-shrouded seas & archipelagos, Cathedral/Church districts, secret society underground hideouts, Spirit World (`planeId = 1`) overlaps.

---

## Track C — Living Ecosystem & Programmatic NPC / Dialogue
- [ ] **Biome Wildlife & Food Webs:** Study lightweight ecological spawning (herbivores, predators, bloodline beasts, scavenging, migration pressure from distant anomalies) so the world feels populated beyond "enemies waiting to fight."
- [ ] **Tier 1 NPCs (Commons / Ambient):** Research grammar-based procedural dialogue (Tracery / Ink / *Caves of Qud* style) grounded in faction, mood, weather, and nearby Chronicle rumors.
- [ ] **Tier 2 NPCs (Notable Individuals):** Research programmatic character generators & social simulation (*RimWorld* traits/backstories, *Shadow of Mordor* Nemesis grudges/promotions, *Talk of the Town* memory/rumor graphs, GOAP / Utility AI daily & long-term goals).
- [ ] **Optional Dialogue Polish:** Evaluate whether curated hand-authored Ink/JSON dialogue trees + dynamic variable substitution beat LLM runtime calls for crispness, speed, and zero quota cost.

---

## Track D — Quota-Safe Content Extraction (Replacing Local Ollama)
- [ ] **Gemini Batch API Workflow:** Configure `tools/lore-ingest/` `gemini-batch` flow using a **dedicated API key** (billing/quota completely separate from IDE/work quota) with the **50% async batch discount**.
- [ ] **High-ROI Dossier Prioritization:** Run extraction first on top-frequency abilities, realms, bloodlines, and monster species (sorted by post-AC `score` + Wiki Audit coverage) rather than all 22,000+ raw terms.
- [ ] **Originalization & Schema Compile Pass (`compile_pack.py`):** Define strict name-scrubbing/originalization rules and Zod/TS validation before emitting `src/sim/data/v3/packs/*.json`.

---

## Track E — Future Low-Fidelity 3D Board Renderer
- [ ] Evaluate swapping `GridCanvas.tsx` for a **Three.js / WebGL instanced low-poly diorama** (`InstancedMesh` beveled elevation columns, low-poly trees/ruins/crystals, tilted orthographic/isometric camera inspired by *CHECKMECH* / *Duelyst*).
- [ ] Evaluate free CC0 **Mesh2Motion** rigs & animations (via GameFeelings MCP `list_animation_rigs` / `search_animations`) for low-poly cultivator/beast silhouettes without touching `src/sim/`.
