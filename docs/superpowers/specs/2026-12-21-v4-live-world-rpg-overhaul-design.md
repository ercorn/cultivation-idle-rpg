# v4 Live-World Cultivation RPG Overhaul — Design Specification

**Date:** 2026-12-21  
**Status:** Draft — Pending User Spec Review  
**Companion Research Briefs:**
- [01-novel-openings-and-fantasy.md](../../research/01-novel-openings-and-fantasy.md) (Chapters 1–100 structural pacing & 5 organic Gateways)
- [02-modern-game-ai-living-world.md](../../research/02-modern-game-ai-living-world.md) (*Game AI Pro*, IAUS Utility AI, Smart Objects & Dual-LOD A-Life)
- [03-narrative-storylets-and-dialogue.md](../../research/03-narrative-storylets-and-dialogue.md) (QBN Storylets, Elan Ruskin Rule Databases & Tracery Rumors)
- [04-live-tick-grid-and-game-feel.md](../../research/04-live-tick-grid-and-game-feel.md) (Live-tick buffering, 60fps interpolation, Web Audio & feel tiers)
- [05-progressive-discovery-and-pacing.md](../../research/05-progressive-discovery-and-pacing.md) (*Proto23*/*Theory of Magic* discovery flags & Seclusion Fast-Forward)
- [06-multi-epoch-worldgen-and-history.md](../../research/06-multi-epoch-worldgen-and-history.md) (60k–100k-year 4-Epoch worldgen & curated pre-baked worlds)

---

## Context & Core Vision

The existing v3 simulation engine (`src/sim/`) has strong data-oriented foundations (chunks, `EntityTable`, 7 normalized paths, Effect VM, Macro Atlas, Story Arcs, Tier 1/Tier 2 NPCs, 240-year history, Wave 1 content pack, and a code-split 3D diorama toggle). However, the game currently feels like a **developer debug panel** rather than a playable, atmospheric cultivation novel:

1. No opening fantasy or living community — Turn 1 spawns cold on empty grass with `P0–P4` planes, 42 `[v3]` abilities, `Power Rank`, `Qi`, `Bloodline`, and `Astral Layer` exposed immediately.
2. Tedious manual `End Turn` button with frozen off-screen/ambient entities and `O(N²)` player-tethered enemy loops.
3. No data-driven branching dialogue, storylet deck, or rumor system capable of scaling to novel-length prose.
4. Shallow 240-year history (40×–400× shorter than the 1,000–100,000-year antiquity common across the 11 reference novels).

This spec transforms the game into an **unstoppable live-heartbeat open-world grid RPG** combining:
- **Live Automatic Heartbeat** (RuneScape / classic MUD rhythm where turns elapse every `1000 ms` and the world never pauses).
- **Strict Progressive UI Discovery** (*Proto23*, *Theory of Magic*, *A Dark Room* — zero supernatural UI on Beat 1).
- **Slow-Burn Novel-Scale Pacing** (empirical Ch 1–100 progression taking months to years of in-world time, paired with **Active Closed-Door Seclusion Fast-Forward** and offline living-world progression).
- **Infinitely Extensible Data-Driven Architecture** (roles, smart objects, storylets, dialogue rules, and rumors are open registries so future exhaustive novel-by-novel extraction drops straight in without engine changes).
- **Novel-Scale 60k–100k-Year 4-Epoch Worldgen** (build-time curated high-fidelity world bundles with hydraulic/thermal erosion + Priority-Flood hydrology, plus optional async Web Worker custom seeds).

---

## Core Architectural Invariants

1. **Pure Deterministic Simulation (`src/sim/`):** Zero `Math.random()`, zero `Date.now()`, zero DOM/React dependencies. All stochastic choices use child streams from `worldSeed` via `nextUint32`.
2. **Never Mutate or Save Inside React `setState` Updaters:** Keep simulation stepping and IndexedDB persistence cleanly outside updater callbacks.
3. **Strict Copyright & Cost Hygiene:** `.lore-local/` stays strictly `.gitignore`d; zero verbatim copyrighted prose or copyrighted character/sect/continent names are committed; `$0` extra external API spend (no paid APIs, no local Ollama).
4. **Data-Driven Extensibility Invariant:** Roles, Smart Objects, Storylets, Dialogue Rules, Rumor Grammars, Items, and Abilities are **open registries** indexed by `Uint16` IDs and `Uint32` affordance tag bitmasks. No closed enums inside hot AI/narrative loops — a future exhaustive reconciliation of all 11 novels adds pure data entries without modifying engine logic.
5. **Non-Blocking Live World:** Neither combat, dialogue, storylets, nor visual hit-stop ever pauses the `1000 ms` simulation clock or swallows player input.

---

## Section 1: Unstoppable Live-Heartbeat Engine, Input Buffer & Tactile Feel

### 1.1 Fixed-Step Live Clock (`src/sim/v3/liveTick.ts`)
- Base cadence: **`TICK_MS = 1000`** (`1.0 Hz`), balancing responsiveness with mobile readability and inline dialogue.
- `useWorldEngine.ts` drives a fixed-step accumulator (`frameTime = Math.min(0.25, dt)`) calling pure `stepLiveBeat(world, inputBuffer)`.
- Missing a beat never locks controls; it executes passive `{ type: 'WAIT' }` (natural rest / Qi trickle once Qi is discovered).
- A subtle diegetic **beat progress arc** renders around the player's tile/mote so players intuitively feel when buffered inputs fire.
- Optional discrete speed multipliers (`speed ∈ {50, 100, 200}` against `TURN_COST = 100`) apply strictly during calm travel/meditation, never breaking exact `1:2:4` determinism.

### 1.2 Next-Beat Input Buffer (`InputBufferState`)
```ts
export type ArmedSlot =
  | { kind: 'ability'; abilityId: string; targetWx: number; targetWy: number; isV3: boolean }
  | { kind: 'interact'; targetWx: number; targetWy: number; npcId?: string }
  | null;

export interface InputBufferState {
  zeroTickToggles: ZeroTickCommand[]; // stance, quick-elixir, dismiss card
  nextAction: PlayerTurnAction | null; // latest explicit tap/WASD overrides moveQueue
  moveQueue: Array<{ wx: number; wy: number }>; // BFS/A* click-to-pathfind path
  armedSlot: ArmedSlot;
  lastBufferedAt: number;
  cancelRequested: boolean;
}
```
**Strict per-beat resolution order:**
1. **Interrupt & Safety Auto-Stop:** Process `cancelRequested` (`Esc`, `Space`, tap self, or mobile Stop button). Also auto-clear `moveQueue` on *Caves of Qud*-style threats: new hostile within `ALERT_RADIUS = 5`, player HP `< 30%`, or hazard surface directly ahead.
2. **Zero-Tick Toggles:** Drain instant stance/guard/quick-elixir commands before damage resolves (without consuming the primary action).
3. **Primary Player Action (first match wins):**
   - `nextAction` (latest explicit directional/attack/interact input)
   - `armedSlot` (execute if in range + elevation bonus, else step 1 tile toward target)
   - `moveQueue.shift()` (auto-target melee if stepping onto a hostile; recompute path once if blocked)
   - Passive `{ type: 'WAIT' }`
4. **AI, Combat & Surface Phase:** Run living-world AI, resolve combat/surfaces/weather, and snapshot `prev → curr` entity positions for the 60fps renderer.

Buffering an input immediately (`< 16 ms`) renders a hollow brass target chevron or dotted jade path preview before the beat rolls over.

### 1.3 60fps Visual Interpolation, Feel & Procedural Web Audio
Shared across `GridCanvas.tsx` (2.5D) and `GridCanvas3D.tsx` (Three.js diorama):
- **Stride Interpolation:** Complete each 1-tile move during the first `24%` (`240 ms`) of the beat using cubic ease-out `e(u) = 1 - (1 - u)^3`, then breathe idly. Hard-snap whenever `|curr - prev| > 2` (teleport, plane shift, respawn).
- **Combat Telegraphing & Micro-Juice:**
  - Track `facing` per entity.
  - Attack lunge: `facing * (TILE_PX * 0.36) * sin(π * s)` over `200 ms` + squash/stretch (`1.18, 0.84`) + `80 ms` white hit-flash.
  - Blocked bump: `0.16 * TILE_PX * sin(π * s)` over `120 ms`.
  - **Threat Telegraphs:** Pulsing crimson ground tile outline during the final `500 ms` before an enemy strike lands; optional True Tile outline for the player's logical coordinate.
  - **Trauma² Camera Shake:** Driven by continuous seeded noise + gentle roll (`<= 0.012 rad`) on heavy tiers, applied strictly after hit-testing coordinates, respecting a `reducedMotion` setting.
- **Zero-Dependency Web Audio Synth (`src/ui/audio/synthAudio.ts`):**
  - Gain buses: `Master ← MusicDuck ← Music`, `SFX`, `Ambience`, `UI` (squared sliders, `<= -1 dBTP` peak, `±1 semitone` pitch variation, unlocked on first user gesture).
  - 5 feedback tiers: Ambient (soft muted jade/woodblock tick), Minor (footstep/buffer puff), Combat (triangle thump + transient crack, `30–45 ms` visual-only hit-stop), Heavy/Crit (sub drop + metallic ring + `-3 dB` duck, `60–80 ms` visual-only hit-stop), Discovery (pentatonic two-note pluck), Breakthrough (pentatonic chord + temple bell FM transient).

---

## Section 2: Zero-GC Living World AI (Data-Driven Registries & Dual-LOD A-Life)

### 2.1 O(1) Spatial Index (`src/sim/v3/spatialIndex.ts`)
Rebuild once per beat with zero heap allocations:
- `occHead: Int16Array(512)` / `occNext: Int16Array(MAX_ENTITIES)` — exact 1-tile occupancy hash.
- `perHead: Int16Array(512)` / `perNext: Int16Array(MAX_ENTITIES)` — 4-tile perception hash.
Eliminates the `O(N²)` linear `getEntitySlotAt()` scans inside `runEnemyTurns()`.

### 2.2 SoA Utility AI (`src/sim/v3/agentAi.ts`)
Parallel typed arrays indexed directly by `EntityTable` slot (`0..255`):
- `roleId: Uint16Array` (open registry index into `ROLES_V3`)
- `factionId: Uint8Array` (index into `FactionOpinionMatrix`)
- `lod: Uint8Array` (`0 = Online`, `1 = MidRange`, `2 = Offline`)
- Normalized drives in `[0, 1]`: `hunger`, `fatigue`, `fear`, `aggression`, `greed`
- `homeWx`, `homeWy`: `Int32Array` anchor coordinates
- Lightweight *RimWorld*-style JobDriver state: `activeAction`, `actionTicks`, `jobPhase`, `jobTimer`, `targetSlot`, `smartObjId`
- Non-omniscient perception memory: `lastKnownWx`, `lastKnownWy`, `memoryTtl` (5 beats)
- Stuck guard: `stuckTicks`, `prevGoalDist` (orthogonal sidestep at 2 stalled beats; release reservation & cooldown at 4)

**Scoring:**
- **Dual-Utility Buckets:** `Survival > Threat > Job/Need > Ambient`.
- **Dave Mark IAUS Compensation Factor:**
  `modFactor = 1 - 1/N`, `compensated = raw + (1 - raw) * modFactor * raw`, multiplied by `actionWeight * (isCurrentAction ? 1.12 : 1.0)` (momentum bonus eliminates dithering). Early-out on `0` veto.

### 2.3 Open Data-Driven Role & Smart-Object Registries
No closed enums inside the AI evaluator. Both registries define behavior purely via drive weights, faction affinities, and `Uint32` affordance tag bitmasks (`meditate`, `refine_pill`, `study`, `patrol`, `preach`, `trade`, `forage`, `hunt`, `ritual`, `recruit`, `duel`, `auction`, `guard_gate`, etc.).

- **`src/sim/data/v3/roles.ts` (Starter ~20+ roles spanning all 11 traditions):**
  Villager, Hunter, Guard, Caravan Merchant, Sect Recruiter, Outer Disciple, Inner Disciple, Sect Steward/Elder, Alchemist, Artifact Refiner, Arcane Scholar, Bloodline Warlock, Occult Investigator/Nightwatcher, Secret-Society Cultist, Tribal Shaman, Rogue Cultivator, Herbivore, Apex Predator, Spirit Beast, Ancient Hibernating Ancestor.
- **`src/sim/data/v3/smartObjects.ts` (Starter ~20+ Smart Object kinds, `MAX_LOCAL_SMART_OBJECTS = 256`):**
  Village Hearth/Inn, Herb/Berry Patch, Water Spring, Market Stall, Guard Post, Shrine/Altar, Spirit Vein, Alchemy Furnace, Scripture Pavilion, Sword-Intent Stele, Pill/Spirit Field, Formation Node, Arcane Observatory, Bloodline Pool, Fog-Port Cathedral, Tribal Totem Hearth, Auction Hall, Secret-Realm Gate, Beast Den, Corpse/Relic Cache.
- Each active Smart Object tracks `capacity`, `reservedCount` (released on completion, interrupt, or death), `charges`, `maxCharges`, and `regenTicks`.

### 2.4 Faction Opinion Matrix & Dual-LOD A-Life
- `FactionOpinionMatrix: Int8Array(NUM_FACTIONS * NUM_FACTIONS)` in `[-100, +100]` (`<= -30` Hostile, `>= +30` Allied), enabling emergent 3-way scenes (predator chases herbivore near village → guard intervenes).
- **LOD 0 (`<= 16` tiles):** Full Utility AI + Smart Objects every beat.
- **LOD 1 (`17–48` tiles):** Staggered every 3 beats with simplified waypoint steps.
- **LOD 2 (`> 48` tiles / unloaded):** Zero per-tile entities; compact `MacroActorPool` (`MAX_MACRO_ACTORS = 64`) ticked every 8 beats for caravans, patrols, and beast drift, resolving probabilistic encounters deterministically and materializing cleanly on chunk load.

---

## Section 3: Strict Progressive Discovery HUD (`DISCOVERY_FLAGS`)

### 3.1 State Model (`src/sim/v2/discovery.ts`)
Add `discoveryFlags: Partial<Record<DiscoveryFlagId, number>>` (flag ID → `worldTick` unlocked) to `WorldState`. Legacy/veteran save migration derives appropriate flags automatically from existing player progress so old saves keep working cleanly.

**Core Rules:**
- Every unlock emits **one diegetic `Chronicle` entry** and a subtle 1-time highlight pulse on the newly revealed UI element — never full-screen tutorial modals.
- **Zero locked placeholders** (`Qi: LOCKED`, `P1 [LOCKED]`) — absent from the DOM until earned.
- Remove hardcoded `[v3]` abilities (`meridian_sword_arc`, `crimson_sovereign_fist`) and the `All (N)` developer ability filter from the player HUD.
- Move `Export / Import (CIRPG2:)` and any debug toggles into a dedicated **Settings** modal.
- Show `protoSkills` rows only once `xp > 0 || rank > 0`.

### 3.2 HUD Visibility Matrix (8 Discovery Tiers)

| Surface / Field | B1: Pure Mortal | B2: Anomaly / Rumor | B3: Qi & Sensing | B4: First Path & Techs | B5: Craft / Form. / Blood | B6: Map & Network | B7: Upper Planes | B8: Legacy |
|---|---|---|---|---|---|---|---|---|
| **StatusBar: Realm / Power Rank** | Hidden | Hidden | Diegetic (*Initiate*) | Full Realm | Full Realm | Full Realm | + Power Rank | + Power Rank |
| **StatusBar: Weather & Time** | Season · Weather | Season · Weather | Full + Temp | Full | Full | Full | Full | Full |
| **StatusBar: Nearest Site `(Xm)`** | Hidden | Hidden | Hidden | Hidden | Hidden | Full (`MAP_ACQUIRED`) | Full | Full |
| **StatusBar: Age / Lifespan** | Age only (`19y`) | Age only | Full (`age/lifespan`) | Full | Full | Full | Full | Full |
| **StatusBar: HP / Stamina / Hunger** | Diegetic (*Healthy*) | Full numbers | Full | Full | Full | Full | Full | Full |
| **StatusBar: Qi & `eff%`** | **Hidden** | **Hidden** | Full | Full | Full | Full | Full | Full |
| **StatusBar: `Comp / Inst`** | **Hidden** | **Hidden** | Hidden | Full | Full | Full | Full | Full |
| **ActionBar: `Forage / Observe / Rest`** | Full | Full | Full | Full | Full | Full | Full | Full |
| **ActionBar: `Set Camp / Seclude`** | Hidden | Full (`CAMP_LEARNED`) | Full | Full | Full | Full | Full | Full |
| **ActionBar: `Move / Action / Swift`** | Hidden | Hidden | Hidden | Full (`COMBAT_ENGAGED`) | Full | Full | Full | Full |
| **ActionBar: Abilities** | **Hidden** | **Hidden** | **Hidden** | Learned only | Learned only | Learned only | Learned only | Learned only |
| **Inspector: Coords `(wx, wy)`** | Hidden | Hidden | Hidden | Hidden | Hidden | Full (`MAP_ACQUIRED`) | Full | Full |
| **Inspector: Terrain / Qi** | Mundane names | + *Unusual* | Full (*Spirit Vein*) | Full | Full | Full | Full | Full |
| **Inspector: Entity / NPC Stats** | Name & role | + Intent | Rough tier | Full stats | Full | Full | Full | Full |
| **Drawers: Tabs** | `Chronicle` | + `Bag`, `Camp` | + `Skills` (earned) | + Paths/Techs | + Craft/Digestion/Blood | + `World Map`, Met NPCs | + Discovered Planes | + Generation/Legacy |

*Remote NPC actions in `Chronicle` are disallowed: greeting, gifting, trading, and sparring require physical proximity on the grid.*

---

## Section 4: Authentic Slow-Burn Progression & Active Seclusion Fast-Forward

### 4.1 5-Stage Early Arc (Grounded in Ch 1–100 Corpus Analysis)
Across all 11 reference novels (~2.29M words in Ch 1–100), reaching Stage 2–3 of an initial cultivation realm spans **months to several in-world years**, dominated by survival labor (Ch 1–30), institutional hierarchy (stewards/elders/peers), resource scraping (herbs/pills/stones), and rising trials/conflict. Progression is strictly **event- and preparation-gated**:

1. **Stage 1 — Mortal Grounding:** Survive hunger, cold, chores, local bullies, and wild beasts in a lived-in frontier settlement.
2. **Stage 2 — First Anomaly & Gateway:** Encounter or earn entry through one of the **5 organic Frontier Gateways**.
3. **Stage 3 — Apprentice / Outer-Tier Grind:** Perform chores/errands, scrape herbs/coin/spirit stones, navigate stewards & rivals, and practice unstable early energy sensing.
4. **Stage 4 — First Bottleneck & Seclusion:** Prepare herbs, notes, or pills; enter **Active Closed-Door Seclusion** for weeks/months to cross Stage 1.
5. **Stage 5 — Establishing as a Proper Cultivator (Stage 2–3):** Survive a real trial/mission/ambush, consolidate foundation, and earn regional mobility & the Regional/World Map.

### 4.2 Active Closed-Door Seclusion Fast-Forward & Offline Living World
- **On-Demand Fast-Forward:** When inside a safe shelter (hut, camp array, outer-sect room, cave abode), the player selects a Seclusion horizon (`7 days`, `1 month`, `3 months`, `6 months`, `1 year`, or custom). The engine runs compressed deterministic world ticks advancing Qi, digestion, bottleneck progress, `ageYears`, weather, NPCs, rival advancement, and active world arcs.
- **Auto-Interrupt Safety:** Seclusion cleanly wakes the player early if danger approaches shelter, rations run dry, `instability` reaches the safe threshold, or a bottleneck finishes.
- **Offline Real-World Parity:** Closing the browser uses the same compression (capped at `8–12` real-world hours per return scaled by shelter tier; excess time converts to modest *Mental Clarity*).
- **Strict Anti-Spam Rules:**
  - Active play yields `~2×–3×` higher value per real-time unit than offline seclusion.
  - **Seclusion/Offline never rolls rare manual drops or unlocks `DISCOVERY_FLAGS`.**
  - Consecutive zero-exploration seclusions trigger **Bottleneck Stagnation** (diminishing comprehension until the player explores, fights, or interacts in the world).
- **Seclusion Summary Scroll:** Returning from active fast-forward or offline seclusion displays a concise 3–6 line narrative scroll (Internal Shift + 1–2 World Drift beats + 1 clear hook back into active play).

---

## Section 5: Three-Layer Scalable Narrative, Dialogue & Storylet Engine

Designed so thousands of lines of novel-grade prose, rumors, and scenes can be added purely as validated JSON data over time without modifying engine code.

### 5.1 Three-Layer Architecture (`src/sim/v3/narrativeTypes.ts`)
1. **Layer 1 — Storylet Deck / QBN (`src/sim/v3/storylets.ts`, `src/sim/data/narrative/storylets/*.json`):**
   - Atomic `StoryletDef` with declarative `FactPredicate[]` (zero `eval()`), `baseSalience + salienceBoosts`, `cooldownHours`, `oncePerRun`, `oncePerWorld`, and `exclusivityGroup`.
   - ***Wildermyth*-Style Role Casting:** Abstract `cast` slots (`speaker`, `rival`, `elder`, `witness`) scored against the live `NotableNpc[]` roster at draw time.
   - Surfaces in a **non-modal Opportunity Tray** (max 4 visible cards sorted by salience) with `expiresAfterHours` and `defaultTimeoutEffects`.
2. **Layer 2 — Elan Ruskin Salience Dialogue Engine (`src/sim/v3/dialogue.ts`, `src/sim/data/narrative/dialogue/*.json`):**
   - Replaces hardcoded switches in `npcs.ts`. Builds a flat `FactBag` (player, NPC, memories, weather, biome, faction standing, active arcs) and selects the highest-scoring matching `DialogueRuleDef` (`criteria.length * 100 + priority`, deterministic tie-break via `nextUint32`).
   - Guarantees a reply via `isFallback: true` rules (`criteria: []`) and writes memories atomically back to the NPC.
3. **Layer 3 — Tracery Rumors & Biased History (`src/sim/v3/rumors.ts`, `src/sim/data/narrative/grammars/*.json`):**
   - Seeded context-free JSON grammars expand world-history `ChronicleEntry` retellings (filtered by faction `RetellingBias`), active arcs, and NPC memories into living village gossip and *Water Ritual* secrets pointing to real macro coordinates `(mx, my)` or buried ruins.
   - Rumors hop between settlements/NPCs over time (`hopCount++`); beyond `hopCount >= 2`, they can embellish into exaggerated cultivation legends.

### 5.2 Non-Blocking Live-Heartbeat UX
- **Snapshot-at-Open, Validate-at-Commit:** Opening a dialogue/storylet captures cast bindings & prose while the world keeps ticking; choices re-validate costs/expiration on click and degrade gracefully if expired.
- **Spatial Placement:** Rendered as a compact **inline card outside the central `5×5` danger zone**. If the player takes damage or a hostile enters melee range (`dist <= 1`), the border pulses crimson with a `⚔ Back` chip rather than hiding the battlefield.
- **Compact Saves:** Persist only IDs, cast bindings, flag sets, cooldown maps, and bounded `rumors[]` (`max 32`) — never rendered prose strings.

### 5.3 CI Validator (`scripts/validate-narrative.ts`)
Runs in CI / tests and fails non-zero on: invalid JSON schema, dead-end storylets, missing fallback rules per concept, contradictory/unreachable predicates, missing string-table keys (`locales/en/*.json`), Tracery recursion depth `> 12`, blocked-term/IP hygiene violations, or exceptions across 1,000 Monte Carlo simulated queries per concept.

### 5.4 Initial Content Pack: Living Frontier Settlement + 5 Organic Gateways
Deterministically places 5 walkable Gateways around the starting frontier settlement:
1. **The Visiting Cloud-Robe Recruiter** (Recruitment / Sect Gateway)
2. **The Sunken Forest Vein & Cracked Relic** (Artifact / Hermit Gateway)
3. **The Black-Lantern Caravan** (Academy / Bloodline Gateway)
4. **The Fog-Crowned Shrine & Missing Watchman** (Occult / Spirit-World Gateway)
5. **The Bone-Carved Palisade Altar** (Tribal / Body-Path Gateway)

---

## Section 6: Quality-First 4-Epoch 100,000-Year Worldgen & Pre-Generated Curated Worlds

### 6.1 4-Pass Pipeline (Scar-Before-Hydrology Coupling)
1. **Pass 1 — Tectonics & Uplift:** Voronoi plates, convergent mountain ridges (`1 - |noise|`), multi-octave elevation on `256×256` `Int8Array`.
2. **Pass 2 — Epoch 0–2 Mythic Gen & Scar Stamps (`Immemorial → Ancient → Shattering`, `60k–100k` years ago):**
   - Top-down *ex post facto* mythic generation stamps `EpochScar`s (`sword_canyon`, `starfall_crater`, `qi_dead_zone`, `miasma_rift`, `petrified_forest`, `submerged_basin`), `AncientRuin` vaults (`depthFloors 1–7`, `sealTier 1–10`), `MythicRelic`s (full `provenance` chain + `truthSummary` vs. `biasedRumors`), and hibernating Ancient Elders.
   - All chronicle timestamps use `yearsAgo` descending toward `0` (Turn 1).
3. **Pass 3 — Hydraulic/Thermal Erosion + Priority-Flood Hydrology:**
   - Because Epoch 0–2 scars are stamped *before* erosion and **201-bucket $O(n)$ Priority-Flood** depression filling, Primordial starfall craters naturally fill with spirit lakes and sword canyons capture eroded river gorges.
   - 3-band latitude prevailing winds create windward precipitation and leeward rain shadows; counting-sort D8 flow accumulation computes true discharge-scaled rivers.
4. **Pass 4 — Epoch 3 Modern Forward Sim (`~1,200` years):**
   - Fast deterministic multi-faction simulation across variable coarse ticks (`50y → 10y`) generating living sects/academies/cities, trade routes, lineages, relic custody transfers, site scars, and active grudges.

### 6.2 Quality Tiers (No Artificial `100 ms` Cap)
- **Primary Mode — Curated Pre-Generated World Bundles (`tools/world-bake/`):** Build-time offline script bakes `1–3` vetted, inspected worlds using `100k–200k` hydraulic/thermal erosion droplets and deep multi-millennial agent-based legends. Ships compact binary/JSON bundles in `public/worlds/` that load in **`< 50 ms`**.
- **Optional Mode — Custom Seed Generation (Web Worker):** Players requesting a fresh random seed run the exact same generator asynchronously in a Web Worker (`1–5 s`, zero UI freeze) with a live *Dwarf Fortress*-style *"Simulating the Immemorial Era..."* chronicle progress view.
- **Fast Preview / Unit Tests:** Lightweight no-droplet pass (`~25–41 ms`) for headless CI seed sweeps (`200+` seeds verifying invariants and byte-identical determinism).

### 6.3 Chunk Projection (`src/sim/v3/landmarks.ts`)
- Projects discharge-scaled river widths (`1–5` tiles), `EpochScar` terrain wounds, `AncientRuin` entrances (keyed by `hash(worldSeed, ruin.id)`), layered sub-vault stairs inside modern sites, and the living starting frontier settlement directly onto `32×32` chunks on approach.

---

## Section 7: Vertical-Slice Delivery Roadmap & Verification

Slices are ordered so **Slice A immediately makes the game playable and fun**, and every subsequent slice lands independently with passing tests, typecheck, and build:

| Slice | Scope | Primary Verification Criteria |
|---|---|---|
| **Slice A — Live Heartbeat, Feel & Progressive Mortal HUD** | `stepLiveBeat` (`1000 ms`), `InputBufferState` + BFS pathing + auto-target melee, 60fps ease-out stride/lunges/telegraphs/Web Audio foley, `DISCOVERY_FLAGS` + clean Beat 1 HUD + Settings modal | Unit tests for buffer priority, auto-stop interrupts, and flag gating; UI test asserting zero Beat 1 spoiler leaks (`Qi`, `P0–P4`, `[v3]`, `Power Rank`, raw coords); live browser check on desktop & mobile viewport. |
| **Slice B — Living World AI, Open Registries & Frontier Settlement** | `EntitySpatialIndex`, `AgentAiState` SoA IAUS AI, open `roles.ts` (~20+) & `smartObjects.ts` (~20+) registries, `FactionOpinionMatrix`, Dual-LOD `MacroActorPool`, populated starting frontier settlement | Headless 500-tick test confirming zero stuck stalls (`> 4` ticks), low action-thrash rate (`<= 1` switch / 4 ticks), deterministic state hashes, and `O(1)` spatial index performance. |
| **Slice C — Narrative Engine, 5 Gateways & Seclusion Fast-Forward** | `storylets.ts`, `dialogue.ts`, `rumors.ts`, `scripts/validate-narrative.ts`, non-blocking inline Dialogue/Opportunity Tray, 5 Gateway arcs (Mortal → Stage 2–3), Active Closed-Door Seclusion Fast-Forward + Summary Scroll | Narrative CI validator passing 1,000-query fuzz test + zero dead-ends/missing fallbacks/IP leaks; unit tests verifying Seclusion auto-interrupts, aging honesty, stagnation, and zero offline flag/rare drops. |
| **Slice D — 4-Epoch 100k-Year Worldgen & Curated Pre-Gen Worlds** | Erosion + 201-bucket Priority-Flood + 3-band wind/D8 hydrology, 4-Epoch generator, `tools/world-bake/` curated bundle, Web Worker custom seed flow, scar/ruin/rumor chunk projection | 200-seed headless sweep verifying zero NaNs, contiguous rivers/lakes, valid scar/ruin bounds, byte-identical reproducibility, `< 50 ms` curated bundle load, and live `WorldMapModal` verification. |
