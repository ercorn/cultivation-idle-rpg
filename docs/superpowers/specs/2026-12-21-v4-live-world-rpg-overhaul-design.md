# v4 Live-World Cultivation RPG Overhaul — Design Specification

**Date:** 2026-12-21  
**Status:** Revision 2 — Pass 1 Audit Fixes Applied (Pending Pass 2 Audit)  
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

1. No opening fantasy or living community — Turn 1 spawns cold near a hostile wolf with `P0–P4` planes, 42 `[v3]` abilities, `Power Rank`, `Qi`, `Bloodline`, and `Astral Layer` exposed immediately.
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

## Core Architectural Invariants & Compatibility Contract

1. **Pure Deterministic Simulation (`src/sim/`):** Zero `Math.random()`, zero `Date.now()`, zero DOM/React dependencies. All stochastic choices use child streams from `worldSeed` via `nextUint32`.
2. **Never Mutate or Save Inside React `setState` Updaters:** Keep simulation stepping and IndexedDB persistence strictly outside updater callbacks.
3. **Strict Copyright & Cost Hygiene:** `.lore-local/` stays strictly `.gitignore`d; zero verbatim copyrighted prose or copyrighted character/sect/continent names are committed; `$0` extra external API spend (no paid APIs, no local Ollama).
4. **Data-Driven Extensibility Invariant:** Roles, Smart Objects, Storylets, Dialogue Rules, Rumor Grammars, Items, and Abilities are **open registries** indexed by `Uint16` IDs / string keys and `Uint32` affordance tag bitmasks. No closed enums inside hot AI/narrative loops.
5. **Non-Blocking Live World:** Neither combat, dialogue, storylets, nor visual hit-stop ever pauses the `1000 ms` simulation clock or swallows player input.
6. **Backward Compatibility (`WorldState.version === 2`) & Test Preservation:**
   - Keep `WorldState.version === 2` with **additive optional fields** defaulted cleanly in `src/sim/v2/migrate.ts` (`serializeWorldState` / `migrateWorldState`).
   - Preserve existing `createInitialWorldState()`, `stepTurn()`, `turnEconomy`, and `stepWorldOffline()` unchanged so all **133 existing v2/v3 unit tests remain green** during Slices A–D.
   - New v4 gameplay uses `createV4InitialWorldState()`, `stepLiveBeat()`, and `stepSeclusionCompression()`.
7. **Canonical Time Scale (Fixes Clock Overloading):**
   - `worldTick: number` — monotonic count of discrete `1000 ms` live beats (or legacy turns inside `stepTurn`).
   - `worldMinutes: number` — canonical in-world calendar clock added to `WorldState` (optional, defaulted to `0` on migration).
   - **Live beat scale:** `1 live beat = 15 in-world minutes` (`4 beats = 1 in-world hour`, `96 beats = 1 in-world day`).
   - **Aging & Calendars:** `ageYears = startingAgeYears + worldMinutes / 525_600` (clamped at `lifespanYears` — see §4.2). Weather/seasons, `cooldownHours`, and `expiresAfterHours` are derived strictly from `worldMinutes / 60`.
   - **Live resource drain:** Per-beat hunger drain in `stepLiveBeat` is **`0.08`** (~12.5 beats per hunger point, ~20 real minutes from full `100` to starving `0` at `1×` speed).
   - **Offline compression ratio:** `1 real minute offline = 1 in-world day` (`1,440` `worldMinutes`), capped at `8–12` real hours per return (`480–720` in-world days), scaled by shelter tier.

---

## Section 1: Unstoppable Live-Heartbeat Engine, Input Buffer & Tactile Feel

### 1.1 Fixed-Step Live Clock (`src/sim/v3/liveTick.ts`) & Safe Persistence (`src/ui/useWorldEngine.ts`)
- Base cadence: **`TICK_MS = 1000`** (`1.0 Hz`).
- Optional **UI wall-clock cadence multiplier** (`0.5× / 1× / 2×` → `2000 / 1000 / 500 ms` per beat), strictly a render/timer rate knob — never alters per-beat simulation math, guaranteeing exact replay determinism.
- `useWorldEngine.ts` gates the `requestAnimationFrame` accumulator loop (`frameTime = Math.min(0.25, dt)`) strictly on **`ready === true`** (after `loadWorldTransactional()` and any curated `worldBundle` hydration finish), preventing an early tick from discarding a saved IndexedDB game.
- **Throttled Persistence (No 1 Hz Save Storm):** Mark `dirtySaveRef.current = true` after each beat; flush `saveWorldTransactional()` at most every **`20 s`** while dirty, plus immediately on `visibilitychange` (`hidden`), `pagehide`/`beforeunload`, Breakthrough, Seclusion completion, Reset, and Import/Export.
- Missing a beat never locks controls; `stepLiveBeat` executes passive `{ type: 'WAIT' }` (added to `PlayerTurnAction`).
- A subtle diegetic **beat progress arc** renders around the player's tile/mote so players intuitively feel when buffered inputs fire.

### 1.2 Retired Tactical Slots & Next-Beat Input Buffer (`InputBufferState`)
- Inside `stepLiveBeat`, **`movePoints`, `hasAction`, and `hasSwift` are retired**: every beat executes **1 Primary Player Action** plus **at most 1 `ZeroTickCommand`** (hard cap: max 1 `QUICK_EAT` per beat to prevent infinite single-tick healing).
- Legacy `stepTurn()` continues honoring `turnEconomy` for existing v2/v3 unit tests.

```ts
export type ZeroTickCommand =
  | { type: 'SET_STANCE'; stance: 'balanced' | 'defensive' | 'meditate' }
  | { type: 'QUICK_EAT'; itemId: string }
  | { type: 'DISMISS_CARD'; cardId: string };

export type ArmedSlot =
  | { kind: 'ability'; abilityId: string; targetWx: number; targetWy: number; isV3: boolean }
  | { kind: 'interact'; targetWx: number; targetWy: number; npcId?: string }
  | null;

export interface InputBufferState {
  zeroTickToggles: ZeroTickCommand[];
  nextAction: PlayerTurnAction | null; // latest explicit tap/WASD overrides moveQueue
  moveQueue: Array<{ wx: number; wy: number }>; // BFS/A* click-to-pathfind path
  armedSlot: ArmedSlot;
  /** UI-only timestamp for preview animations. FORBIDDEN inside stepLiveBeat(). */
  lastBufferedAt: number;
  cancelRequested: boolean;
}
```

**Strict per-beat resolution order (deterministically ignores `lastBufferedAt`):**
1. **Interrupt & Safety Auto-Stop:** Process `cancelRequested` (`Esc`, `Space`, tap self, or mobile Stop button). Also auto-clear `moveQueue` on *Caves of Qud*-style threats: new hostile within `ALERT_RADIUS = 5`, player HP `< 30%`, or hazard surface directly ahead.
2. **Zero-Tick Toggles:** Drain valid `zeroTickToggles` (max 1 `QUICK_EAT` per beat) before damage resolves.
3. **Primary Player Action (first match wins):**
   - `nextAction` (latest explicit directional/attack/interact/wait input)
   - `armedSlot` (execute if in range + elevation bonus, else step 1 tile toward target)
   - `moveQueue.shift()` (auto-target melee if stepping onto a hostile; recompute path once if blocked)
   - Passive `{ type: 'WAIT' }`
4. **AI, Combat & Surface Phase:** Run living-world AI, resolve combat/surfaces/weather, advance `worldTick += 1` and `worldMinutes += 15`, and snapshot `prev → curr` entity positions for the 60fps renderer.

Buffering an input immediately (`< 16 ms`) renders a hollow brass target chevron or dotted jade path preview before the beat rolls over.

### 1.3 60fps Visual Interpolation, Feel & Procedural Web Audio
Shared across `GridCanvas.tsx` (2.5D) and `GridCanvas3D.tsx` (Three.js diorama):
- **Stride Interpolation:** Complete each 1-tile move during the first `24%` (`240 ms`) of the beat using cubic ease-out `e(u) = 1 - (1 - u)^3`, then breathe idly. Hard-snap whenever `|curr - prev| > 2` (teleport, plane shift, respawn).
- **Combat Telegraphing & Micro-Juice:**
  - Track `facing` per entity.
  - Attack lunge: `facing * (TILE_PX * 0.36) * sin(π * s)` over `200 ms` + squash/stretch (`1.18, 0.84`) + `80 ms` white hit-flash.
  - Blocked bump: `0.16 * TILE_PX * sin(π * s)` over `120 ms`.
  - **Threat Telegraphs:** Pulsing crimson ground tile outline during the final `500 ms` before an enemy strike lands; optional True Tile outline for the player's logical coordinate.
  - **Trauma² Camera Shake:** Continuous seeded noise + gentle roll (`<= 0.012 rad`) on heavy tiers, applied strictly after hit-testing coordinates, respecting a `reducedMotion` setting.
- **Zero-Dependency Web Audio Synth (`src/ui/audio/synthAudio.ts`):**
  - Strictly guarded with `typeof AudioContext !== 'undefined'` (safe no-op in jsdom/Vitest headless tests).
  - Gain buses: `Master ← MusicDuck ← Music`, `SFX`, `Ambience`, `UI` (squared sliders, `<= -1 dBTP` peak, `±1 semitone` pitch variation, unlocked on first user gesture).
  - 5 feedback tiers: Ambient, Minor, Combat (`30–45 ms` visual-only hit-stop), Heavy/Crit (`60–80 ms` visual-only hit-stop), Discovery, Breakthrough.

---

## Section 2: Zero-GC Living World AI (COW Partition, Open Registries & Dual-LOD A-Life)

### 2.1 Ephemeral Scratch vs. Persisted COW State (Fixes COW vs. Zero-GC Conflict)
To satisfy both `AGENTS.md` COW immutability and low-GC 1 Hz execution:
- **Ephemeral Module-Scoped Scratch Buffers (never on `WorldState`, never serialized):**
  - `EntitySpatialIndex` (`occHead: Int16Array(512)`, `occNext: Int16Array(MAX_ENTITIES)`, `perHead: Int16Array(512)`, `perNext: Int16Array(MAX_ENTITIES)`) — rebuilt cleanly once per beat (`O(1)` lookup, zero heap allocations).
  - IAUS consideration scratch array (`Float32Array(16)`) — overwritten before read.
- **Persisted Deterministic State (`WorldState` optional fields, JSON-safe flat arrays, COW-cloned on mutation in `stepLiveBeat`):**
  - `agentAi: AgentAiRecord[]` (parallel flat numeric fields per active entity slot `0..255`, serialized cleanly as plain JSON arrays in `src/sim/v2/migrate.ts` without `{"0":...}` typed-array bugs).
  - `smartObjects: SmartObjectRecord[]` (`MAX_LOCAL_SMART_OBJECTS = 256`).
  - `factionRelations: number[]` (row-major `NUM_FACTIONS × NUM_FACTIONS`, values `[-100, +100]`).
  - `macroActors: MacroActorRecord[]` (`MAX_MACRO_ACTORS = 64`).
- **Load/Hydration Repair:** `migrateWorldState()` recomputes every `SmartObjectRecord.reservedCount` directly from active `agentAi[].smartObjId` references (preventing permanent reservation leaks after crash/reload) and resets ephemeral `stuckTicks`/`prevGoalDist`.

### 2.2 IAUS Utility AI (`src/sim/v3/agentAi.ts`)
Each `AgentAiRecord` holds:
- `roleId: string` (key into open `ROLES_V3` registry)
- `factionId: number` (index into `factionRelations`)
- `lod: 0 | 1 | 2` (`0 = Online <= 16t`, `1 = MidRange 17–48t`, `2 = Offline > 48t`)
- Normalized drives in `[0, 1]`: `hunger`, `fatigue`, `fear`, `aggression`, `greed`
- `homeWx`, `homeWy`: anchor coordinates
- Lightweight *RimWorld*-style JobDriver state: `activeAction`, `actionTicks`, `jobPhase`, `jobTimer`, `targetSlot`, `smartObjId`
- Non-omniscient perception memory: `lastKnownWx`, `lastKnownWy`, `memoryTtl` (5 beats)
- Stuck guard: `stuckTicks`, `prevGoalDist` (orthogonal sidestep at 2 stalled beats; release reservation & cooldown at 4)

**Scoring:** Dual-Utility Buckets (`Survival > Threat > Job/Need > Ambient`) + Dave Mark's IAUS compensation factor (`modFactor = 1 - 1/N`, `compensated = raw + (1 - raw) * modFactor * raw`) × `actionWeight` × `(isCurrentAction ? 1.12 : 1.0)`.

### 2.3 `EntityTable` ↔ `NotableNpc` Unification
- Add optional `notableNpcId?: string` on `EntitySlot`.
- When a `NotableNpc` is materialized inside LOD 0/1, its `EntitySlot.wx/wy` is the single authoritative board coordinate; on dematerialization (LOD 2) or save, `(wx, wy)` syncs back to `NotableNpc.lastWx/lastWy`.
- If `EntityTable` is full (`256`), evict the farthest non-notable LOD 1 ambient wildlife slot before spawning a Notable NPC or player-adjacent creature.
- If a materialized `NotableNpc` dies (`hp <= 0`), set `alive: false` on the `NotableNpc` record and despawn the slot.
- Map existing `EntityFaction` strings cleanly into `factionRelations`: `'player' → 0`, `'village' → 1`, `'sect' → 2`, `'beast_herbivore' → 3`, `'beast_predator' → 4`, `'rogue' → 5`, `'summon' → 6`.

### 2.4 Open Data-Driven Role & Smart-Object Registries
No closed enums inside the AI evaluator. Both registries define behavior purely via drive weights, faction affinities, and `Uint32` affordance tag bitmasks (`meditate`, `refine_pill`, `study`, `patrol`, `preach`, `trade`, `forage`, `hunt`, `ritual`, `recruit`, `duel`, `auction`, `guard_gate`, etc.).

- **`src/sim/data/v3/roles.ts` (~20+ starter roles spanning all 11 traditions):** Villager, Hunter, Guard, Caravan Merchant, Sect Recruiter, Outer Disciple, Inner Disciple, Sect Steward/Elder, Alchemist, Artifact Refiner, Arcane Scholar, Bloodline Warlock, Occult Investigator/Nightwatcher, Secret-Society Cultist, Tribal Shaman, Rogue Cultivator, Herbivore, Apex Predator, Spirit Beast, Ancient Hibernating Ancestor.
- **`src/sim/data/v3/smartObjects.ts` (~20+ starter Smart Object kinds):** Village Hearth/Inn, Herb/Berry Patch, Water Spring, Market Stall, Guard Post, Shrine/Altar, Spirit Vein, Alchemy Furnace, Scripture Pavilion, Sword-Intent Stele, Pill/Spirit Field, Formation Node, Arcane Observatory, Bloodline Pool, Fog-Port Cathedral, Tribal Totem Hearth, Auction Hall, Secret-Realm Gate, Beast Den, Corpse/Relic Cache.

---

## Section 3: Strict Progressive Discovery HUD (`DISCOVERY_FLAGS`)

### 3.1 Complete `DiscoveryFlagId` Catalog (`src/sim/v2/discovery.ts`)
Stored on `WorldState` as `discoveryFlags?: Partial<Record<DiscoveryFlagId, number>>` (flag ID → `worldTick` unlocked). Existing veteran saves derive flags automatically during migration.

```ts
export const DISCOVERY_FLAGS = {
  // B1: Pure Mortal (always true on new v4 world)
  MORTAL_AWARENESS: 'mortal_awareness',
  // B2: First Hardship / Anomaly / Rumor
  FIRST_HARDSHIP_SKILL: 'first_hardship_skill',
  FIRST_ANOMALY_SEEN: 'first_anomaly_seen',
  FIRST_RUMOR_HEARD: 'first_rumor_heard',
  CAMP_LEARNED: 'camp_learned',
  // B3: Qi & Sensing
  QI_SENSED: 'qi_sensed',
  APPRAISAL_SENSE: 'appraisal_sense',
  LIFESPAN_AWARE: 'lifespan_aware',
  EFFICIENCY_AWARE: 'efficiency_aware',
  // B4: First Path & Techniques
  FIRST_MANUAL_FOUND: 'first_manual_found',
  PATH_AWAKENED: 'path_awakened',
  FOUNDATION_AWARE: 'foundation_aware',
  DEVIATION_RISK_KNOWN: 'deviation_risk_known',
  COMBAT_ENGAGED: 'combat_engaged',
  // B5: Alchemy / Crafting / Formations / Bloodline
  CRAFTING_DISCOVERED: 'crafting_discovered',
  FORMATION_DISCOVERED: 'formation_discovered',
  DIGESTION_AWARE: 'digestion_aware',
  BLOODLINE_AWAKENED: 'bloodline_awakened',
  // B6: Regional & World Map / Social Network
  LOCAL_LANDMARK_FOUND: 'local_landmark_found',
  MAP_ACQUIRED: 'map_acquired',
  NPC_NETWORK_KNOWN: 'npc_network_known',
  WORLD_ARCS_ACTIVE: 'world_arcs_active',
  // B7: Upper Planes
  ASTRAL_PERCEPTION: 'astral_perception',
  PLANE_BREACH_KNOWN: 'plane_breach_known',
  POWER_RANK_KNOWN: 'power_rank_known',
  // B8: Legacy / Reincarnation
  LEGACY_ARCHIVE_UNLOCKED: 'legacy_archive_unlocked',
} as const;
```

**Core Rules:**
- Every unlock emits **one diegetic `Chronicle` entry** + subtle 1-time highlight pulse on the newly revealed UI element — never full-screen modals.
- **Zero locked placeholders** (`Qi: LOCKED`, `P1 [LOCKED]`) — absent from the DOM until earned.
- Remove hardcoded `[v3]` abilities and the `All (N)` developer ability filter from the player HUD.
- Move `Export / Import (CIRPG2:)` and any debug toggles into a dedicated **Settings** modal.
- Show `protoSkills` rows only once `xp > 0 || rank > 0`.

### 3.2 Beat 1 Safe Mortal Start (`createV4InitialWorldState`) & Slice A Continuity
- **Safe Start (No Turn-1 Wolf Deaths):** `createV4InitialWorldState()` spawns the player inside a Guard-protected Frontier Settlement clearing (zero hostiles within `dist <= 10`).
- **Pure Mortal Starter Inventory:** Zero `spiritStones`, zero `qi_breathing_scroll`, zero `ember_spark`, zero `orthodox_qi`, zero supernatural paths. Starts with mundane rations (`wild_fruit: 2`).
- **`Bag` Visible in Beat 1 (Zero Starvation Soft-Lock):** `Bag` is always visible for mundane food and tools; **`Spirit Stones` currency row stays hidden** until `QI_SENSED`.
- **Slice A Minimal Organic Unlock Hooks (Playable Before Slices B & C):** Observing an unusual tile/vein unlocks `FIRST_ANOMALY_SEEN` + `QI_SENSED`; foraging/enduring hunger unlocks `FIRST_HARDSHIP_SKILL`; resting unlocks `CAMP_LEARNED`; taking/dealing damage unlocks `COMBAT_ENGAGED`; NPC interactions use existing `getNotableNpcAtTile()` with a strict **`dist <= 1` proximity check** (remote `Chronicle` NPC buttons removed immediately).

### 3.3 HUD Visibility Matrix (8 Discovery Tiers)

| Surface / Field | B1: Pure Mortal | B2: Anomaly / Rumor | B3: Qi & Sensing | B4: First Path & Techs | B5: Craft / Form. / Blood | B6: Map & Network | B7: Upper Planes | B8: Legacy |
|---|---|---|---|---|---|---|---|---|
| **StatusBar: Realm / Power Rank** | Hidden | Hidden | Diegetic (*Initiate*) | Full Realm | Full Realm | Full Realm | + Power Rank | + Power Rank |
| **StatusBar: Weather & Time** | Season · Weather | Season · Weather | Full + Temp | Full | Full | Full | Full | Full |
| **StatusBar: Nearest Site `(Xm)`** | Hidden | Hidden | Hidden | Hidden | Hidden | Full (`MAP_ACQUIRED`) | Full | Full |
| **StatusBar: Age / Lifespan** | Age only (`19y`) | Age only | Full (`age/lifespan`) | Full | Full | Full | Full | Full |
| **StatusBar: HP / Stamina / Hunger** | Diegetic (*Healthy*) | Full numbers | Full | Full | Full | Full | Full | Full |
| **StatusBar: Qi & `eff%`** | **Hidden** | **Hidden** | Full | Full | Full | Full | Full | Full |
| **StatusBar: `Comp / Inst`** | **Hidden** | **Hidden** | Hidden | Full | Full | Full | Full | Full |
| **ActionBar: `Forage / Observe / Rest / Stop`** | Full | Full | Full | Full | Full | Full | Full | Full |
| **ActionBar: `Set Camp / Seclude`** | Hidden | Full (`CAMP_LEARNED`) | Full | Full | Full | Full | Full | Full |
| **ActionBar: Abilities** | **Hidden** | **Hidden** | **Hidden** | Learned only | Learned only | Learned only | Learned only | Learned only |
| **Inspector: Coords `(wx, wy)`** | Hidden | Hidden | Hidden | Hidden | Hidden | Full (`MAP_ACQUIRED`) | Full | Full |
| **Inspector: Terrain / Qi** | Mundane names | + *Unusual* | Full (*Spirit Vein*) | Full | Full | Full | Full | Full |
| **Inspector: Entity / NPC Stats** | Name & role | + Intent | Rough tier | Full stats | Full | Full | Full | Full |
| **Drawers: Tabs** | `Chronicle`, `Bag` (mundane) | + `Camp` | + `Skills` (earned) | + Paths/Techs | + Craft/Digestion/Blood | + `World Map`, Met NPCs | + Discovered Planes | + Generation/Legacy |

---

## Section 4: Authentic Slow-Burn Progression & Active Seclusion Fast-Forward

### 4.1 5-Stage Early Arc (Grounded in Ch 1–100 Corpus Analysis)
Across all 11 reference novels (~2.29M words in Ch 1–100), reaching Stage 2–3 spans **months to several in-world years**. Progression is strictly **event- and preparation-gated**:
1. **Stage 1 — Mortal Grounding:** Survive hunger, cold, chores, local bullies, and wild beasts in the frontier settlement.
2. **Stage 2 — First Anomaly & Gateway:** Encounter or earn entry via one of the **5 organic Frontier Gateways**.
3. **Stage 3 — Apprentice / Outer-Tier Grind:** Perform chores/errands, scrape herbs/coin/spirit stones, navigate stewards & rivals, stabilize early energy sensing.
4. **Stage 4 — First Bottleneck & Seclusion:** Prepare herbs/notes/pills; enter **Active Closed-Door Seclusion** for weeks/months to cross Stage 1.
5. **Stage 5 — Establishing as a Proper Cultivator (Stage 2–3):** Survive a real trial/mission/ambush, consolidate foundation, and earn regional mobility & the Regional/World Map.

### 4.2 Active Closed-Door Seclusion Fast-Forward & Offline Living World (`stepSeclusionCompression`)
- **On-Demand Fast-Forward:** Inside a safe shelter, select a Seclusion horizon (`7 days`, `1 month`, `3 months`, `6 months`, `1 year`, or custom). Runs compressed deterministic ticks advancing Qi, digestion, bottleneck progress, `worldMinutes`, `ageYears`, weather, NPCs, rival advancement, and active world arcs.
- **Auto-Interrupt & Lifespan Safety:**
  - Wakes early if danger approaches shelter, rations run dry, `instability` reaches safe threshold, or a bottleneck finishes.
  - Wakes with a mortality warning at **`ageYears >= lifespanYears - 0.1`**; if a tick reaches `ageYears >= lifespanYears`, triggers **`reincarnateIntoNextLifetime()`** (never violating `validateWorldState`'s `ageYears <= lifespanYears + 1e-6` invariant).
- **Offline Real-World Parity:** Uses the exact same compression (`1 real minute offline = 1 in-world day`, capped at `8–12` real hours per return scaled by shelter tier; excess time converts to modest *Mental Clarity*).
- **Strict Anti-Spam Rules:** Active play yields `~2×–3×` higher value per real-time unit; **Seclusion/Offline never rolls rare manual drops or unlocks `DISCOVERY_FLAGS`**; consecutive zero-exploration seclusions trigger **Bottleneck Stagnation**.
- **Seclusion Summary Scroll:** Concise 3–6 line narrative scroll (Internal Shift + 1–2 World Drift beats + 1 clear hook back into active play).

---

## Section 5: Three-Layer Scalable Narrative, Dialogue & Storylet Engine

### 5.1 Three-Layer Architecture (`src/sim/v3/narrativeTypes.ts`)
1. **Layer 1 — Storylet Deck / QBN (`src/sim/v3/storylets.ts`, `src/sim/data/narrative/storylets/*.json`):** Atomic `StoryletDef` with declarative `FactPredicate[]` (zero `eval()`), `baseSalience + salienceBoosts`, `cooldownHours`, `oncePerRun`, `oncePerWorld`, `exclusivityGroup`, and *Wildermyth*-style `cast` slots bound to `NotableNpc[]`.
2. **Layer 2 — Elan Ruskin Salience Dialogue (`src/sim/v3/dialogue.ts`, `src/sim/data/narrative/dialogue/*.json`):** Flat `FactBag` query selecting highest `criteria.length * 100 + priority`, guaranteed `isFallback: true` lines, atomic memory writes.
3. **Layer 3 — Tracery Rumors & `WorldLoreSource` Adapter (`src/sim/v3/rumors.ts`, `src/sim/data/narrative/grammars/*.json`):** Reads world history via a thin `WorldLoreSource` interface so Slice C works cleanly on existing v3 `WorldHistory` (`historySim.ts`) and seamlessly upgrades to Slice D's 4-Epoch `EpochScar` / `AncientRuin` / `RetellingBias` data. Rumors hop between settlements (`hopCount++`) and embellish beyond `hopCount >= 2`.

### 5.2 Non-Blocking Live-Heartbeat UX (Desktop & Mobile)
- **Snapshot-at-Open, Validate-at-Commit:** Opening a scene captures cast bindings & prose while the world keeps ticking; choices re-validate costs/expiration on click.
- **Desktop (`>= 640px`):** Non-modal Opportunity Tray (max 4 cards sorted by salience) + inline Dialogue Card anchored outside the central `5×5` danger zone.
- **Mobile (`< 640px`):** Opportunity Tray collapses into a compact top-right badge pill (`N Events`); inline Dialogue opens as a compact bottom sheet. If hit or hostile enters melee range (`dist <= 1`), border pulses crimson and collapses to a `⚔ Back` chip.
- **Compact Saves:** Persist only IDs, cast bindings, flag sets, cooldown maps, and bounded `rumors[]` (`max 32`) — never rendered prose strings.

### 5.3 CI Validator (`scripts/validate-narrative.ts`) & Initial 5 Gateways Pack
- Validator enforces JSON schema, dead-end detection, fallback completeness, contradictory predicates, string-table integrity (`locales/en/*.json`), Tracery recursion cap (`12`), blocked-term/IP hygiene, and 1,000-query Monte Carlo fuzzing.
- Initial content pack places 5 walkable Gateways around the starting frontier settlement: **Visiting Cloud-Robe Recruiter**, **Sunken Forest Vein & Cracked Relic**, **Black-Lantern Caravan**, **Fog-Crowned Shrine & Missing Watchman**, and **Bone-Carved Palisade Altar**.

---

## Section 6: Quality-First 4-Epoch 100,000-Year Worldgen & Pre-Generated Curated Worlds

### 6.1 4-Pass Pipeline (Scar-Before-Hydrology Coupling)
1. **Pass 1 — Tectonics & Uplift:** Voronoi plates, convergent ridges (`1 - |noise|`), multi-octave elevation on `256×256` `Int8Array`.
2. **Pass 2 — Epoch 0–2 Mythic Gen & Scar Stamps (`60k–100k` years ago):** Stamps `EpochScar`s (`sword_canyon`, `starfall_crater`, `qi_dead_zone`, `miasma_rift`, `petrified_forest`, `submerged_basin`), `AncientRuin` vaults, `MythicRelic`s (provenance + `truthSummary` vs. `biasedRumors`), and hibernating Ancient Elders using `yearsAgo` descending toward `0`.
3. **Pass 3 — Hydraulic/Thermal Erosion + 201-Bucket Priority-Flood Hydrology:** Starfall craters fill naturally with spirit lakes; sword canyons capture eroded river gorges; 3-band latitude winds + D8 flow accumulation yield discharge-scaled rivers.
4. **Pass 4 — Epoch 3 Modern Forward Sim (`~1,200` years):** Variable coarse ticks (`50y → 10y`) producing living factions, trade routes, lineages, relic custody wars, and active grudges.

### 6.2 Quality Tiers & Sync Hydration Contract (`worldBridge.ts`)
- Persist **`worldBundleId?: string`** on `WorldState`.
- Add synchronous pre-hydration API **`registerWorldBundle(worldSeed, bundleId, atlas, history)`** in `src/sim/v3/worldBridge.ts`, called during UI boot *after* `await fetch('/worlds/...')` or Web Worker completion and *before* `ready = true` or `migrateWorldState()` finishes. This guarantees reloads never silently drift back to an un-eroded map.
- **Curated Pre-Generated Worlds (`tools/world-bake/`):** Build-time offline baker runs `100k–200k` hydraulic/thermal erosion droplets + deep legends for `1–3` vetted worlds (`< 50 ms` browser load).
- **Optional Custom Seed (Web Worker):** Runs asynchronously (`1–5 s`, zero UI freeze) with live era-simulation progress view.
- **Headless Tests / Fallback:** Fast synchronous no-droplet generator (`~25–41 ms`) for 200-seed CI sweeps.

### 6.3 Chunk Projection (`src/sim/v3/landmarks.ts`)
Projects discharge-scaled river widths (`1–5` tiles), `EpochScar` terrain wounds, `AncientRuin` entrances (`hash(worldSeed, ruin.id)`), layered sub-vault stairs inside modern sites, and the living starting frontier settlement onto `32×32` chunks on approach.

---

## Section 7: Vertical-Slice Delivery Roadmap & Verification

| Slice | Scope | Primary Verification Criteria |
|---|---|---|
| **Slice A — Live Heartbeat, Feel & Progressive Mortal HUD** | `stepLiveBeat` (`1000 ms`, `worldMinutes`, `0.08` hunger drain), `InputBufferState` + BFS pathing + auto-target melee, `ready`-gated loop & `20 s` throttled saves, 60fps ease-out stride/lunges/telegraphs/Web Audio (`AudioContext` guard), `createV4InitialWorldState`, `DISCOVERY_FLAGS` + clean Beat 1 HUD (mundane `Bag` open, Settings modal, proximity NPC guard) | Unit tests for buffer priority, zero-tick caps, `lastBufferedAt` independence, auto-stop interrupts, flag gating, migration round-trip; existing 133 tests stay green; UI test asserting zero Beat 1 leaks; live desktop/mobile check. |
| **Slice B — Living World AI, Open Registries & Frontier Settlement** | Ephemeral `EntitySpatialIndex`, COW JSON-safe `AgentAiRecord` SoA AI, open `roles.ts` (~20+) & `smartObjects.ts` (~20+), `notableNpcId` unification, `factionRelations`, Dual-LOD `MacroActorPool`, populated starting frontier settlement | Headless 500-tick test confirming zero stuck stalls (`> 4` ticks), `<= 1` action switch / 4 ticks, `reservedCount` recompute on load, deterministic hashes, and `O(1)` spatial index speed. |
| **Slice C — Narrative Engine, 5 Gateways & Seclusion Fast-Forward** | `storylets.ts`, `dialogue.ts`, `rumors.ts` + `WorldLoreSource` adapter, `scripts/validate-narrative.ts`, responsive desktop/mobile Dialogue & Opportunity UI, 5 Gateway arcs (Mortal → Stage 2–3), `stepSeclusionCompression` + lifespan/reincarnation guard + Summary Scroll | Narrative CI validator passing 1,000-query fuzz test + zero dead-ends/missing fallbacks/IP leaks; unit tests verifying Seclusion auto-interrupts, aging honesty, lifespan guard, stagnation, and zero offline flag/rare drops. |
| **Slice D — 4-Epoch 100k-Year Worldgen & Curated Pre-Gen Worlds** | Erosion + 201-bucket Priority-Flood + 3-band wind/D8 hydrology, 4-Epoch generator, `worldBundleId` + `registerWorldBundle`, `tools/world-bake/` curated bundle, Web Worker custom seed flow, scar/ruin/rumor chunk projection | 200-seed headless sweep verifying zero NaNs, contiguous rivers/lakes, valid scar/ruin bounds, byte-identical determinism, `< 50 ms` curated bundle load, and reload parity check. |
