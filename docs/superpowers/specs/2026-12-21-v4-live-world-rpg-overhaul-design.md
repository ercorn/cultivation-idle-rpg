# v4 Live-World Cultivation RPG Overhaul — Design Specification

**Date:** 2026-12-21  
**Status:** Revision 4 — Pass 3 Final Audit Clean (0 Critical; all 4 Important + 3 Minor notes patched)  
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
4. **Data-Driven Extensibility Invariant:** Roles, Smart Objects, Storylets, Dialogue Rules, Rumor Grammars, Items, and Abilities are **open registries** indexed by string IDs / `Uint16` indices and `Uint32` affordance tag bitmasks. No closed enums inside hot AI/narrative loops.
5. **Non-Blocking Live World:** Neither combat, dialogue, storylets, nor visual hit-stop ever pauses the `1000 ms` simulation clock or swallows player input.
6. **Backward Compatibility (`WorldState.version === 2`) & Test Preservation:**
   - Keep `WorldState.version === 2` with **additive optional fields** defaulted cleanly in `src/sim/v2/migrate.ts` (`serializeWorldState` / `migrateWorldState`).
   - Preserve existing `createInitialWorldState()`, `stepTurn()`, `turnEconomy`, and `stepWorldOffline()` unchanged so all **133 existing v2/v3 unit tests remain green** during Slices A–D.
   - New v4 gameplay uses `createV4InitialWorldState()`, `stepLiveBeat()`, and `stepSeclusionCompression()`. Default new-world factory in `src/ui/useWorldEngine.ts` and `src/storage/indexedDb.ts` switches to `createV4InitialWorldState()`.
7. **Canonical Time Scale (`worldMinutes` + `birthWorldMinutes`):**
   - `worldMinutes: number` — single monotonic in-world calendar timeline on `WorldState` (default `0`). **All** v4 timestamps (`discoveryFlags`, `ChronicleEntry.worldMinutes`, `cooldownUntilMin`, `expiresAfterHours`, `gravelyInjuredUntilMin`) derive from `worldMinutes` (`hours = worldMinutes / 60`).
   - `worldTick: number` — monotonic simulation step counter (`+1` per `1000 ms` live beat, `+1` per compressed secluded/offline day, `+1` per legacy `stepTurn` call).
   - `cultivator.startingAgeYears: number` (default `16` for new worlds; on migrating a legacy save, initialized to `existing.cultivator.ageYears` so age never resets) and `cultivator.birthWorldMinutes: number` (default `0`). Reset `startingAgeYears = 16` and `birthWorldMinutes = worldMinutes` on `reincarnateIntoNextLifetime()` so youth resets **without** rewinding `worldMinutes`.
   - **Age formula (zero float drift):** `ageYears = startingAgeYears + (worldMinutes - birthWorldMinutes) / 525_600`.
   - **Live beat scale:** `1 live beat = 15 in-world minutes` (`4 beats = 1 hour`, `96 beats = 1 day`).
   - **Live resource drain:** Per-beat hunger drain in `stepLiveBeat` is **`0.08`** (~20.8 real minutes from `100` to `0` at `1×`).
   - **Offline compression ratio:** `1 real minute offline = 1 in-world day` (`1,440 worldMinutes`), capped by shelter tier (`8–12` real hours → `480–720` in-world days).

### Explicit Additive `WorldState` Optional Fields & Validation (`src/sim/v2/invariants.ts`)
- `worldMinutes?: number` (finite, `>= 0`)
- `worldBundleId?: string` (optional non-empty ID)
- `discoveryFlags?: Partial<Record<DiscoveryFlagId, number>>` (maps flag ID → `worldMinutes` unlocked, finite `>= 0`)
- `gravelyInjuredUntilMin?: number` (finite `>= 0`; active when `> worldMinutes`)
- `seclusionStreak?: number` (integer `>= 0`)
- `cultivator.startingAgeYears?: number` (finite, `> 0`)
- `cultivator.birthWorldMinutes?: number` (finite, `<= worldMinutes`)
- `ChronicleEntry.worldMinutes?: number` (optional additive field alongside existing `tick: number`)
- `agentAi?: (AgentAiRecord | null)[]` (sparse AoS matching `EntityTable.slots` indices `0..255`, fixed length `<= MAX_ENTITIES`, COW-cloned per mutated record)
- `smartObjects?: SmartObjectRecord[]` (length `<= 256`)
- `factionRelations?: number[]` (row-major `NUM_FACTIONS × NUM_FACTIONS`, finite in `[-100, 100]`)
- `macroActors?: MacroActorRecord[]` (length `<= 64`)
- `narrativeState?: { activeStorylets: StoryletInstance[]; firedStoryletIds: string[]; cooldownUntilMin: Record<string, number>; dialogueMemoryFlags: Record<string, boolean>; rumors: RumorRecord[] }` (`rumors.length <= 32`)

---

## Section 1: Unstoppable Live-Heartbeat Engine, Input Buffer & Tactile Feel

### 1.1 Fixed-Step Live Clock (`src/sim/v3/liveTick.ts`) & Safe Persistence (`src/ui/useWorldEngine.ts`)
- Base cadence: **`TICK_MS = 1000`** (`1.0 Hz`).
- Optional **UI wall-clock cadence multiplier** (`0.5× / 1× / 2×` → `2000 / 1000 / 500 ms` per beat), strictly a timer-rate knob — never alters per-beat simulation math.
- `useWorldEngine.ts` gates the `requestAnimationFrame` accumulator loop (`frameTime = Math.min(0.25, dt)`) strictly on **`ready === true`** (after raw IndexedDB peek, optional world bundle fetch, and `migrateWorldState()` finish).
- **Throttled Persistence:** Mark `dirtySaveRef.current = true` after each beat; flush `saveWorldTransactional()` at most every **`20 s`** while dirty, plus immediately on `visibilitychange` (`hidden`), `pagehide`/`beforeunload`, Breakthrough, Seclusion completion, Reset, and Import/Export.
- Missing a beat never locks controls; `stepLiveBeat` executes passive `{ type: 'WAIT' }`.
- **Exhaustiveness:** Add `{ type: 'WAIT' }` to `PlayerTurnAction` and handle it explicitly in legacy `stepTurn()` (passes turn / recovers stamina) so TypeScript stays exhaustive.
- **Helper Extraction (Slice A):** Extract `turnEconomy`-agnostic combat helpers (`computePlayerAtk`, `computePlayerDef`, `applyStrike`) from `src/sim/v2/turn.ts` for reuse in `stepLiveBeat`. During Slice A (before Slice B ships `agentAi.ts`), `stepLiveBeat` Phase 4 runs a minimal legacy enemy step.

### 1.2 Retired Tactical Slots & Next-Beat Input Buffer (`InputBufferState`)
Inside `stepLiveBeat`, **`movePoints`, `hasAction`, and `hasSwift` are retired**: each beat resolves **1 Primary Player Action** + **max 1 `QUICK_EAT`** zero-tick toggle. Legacy `stepTurn()` retains `turnEconomy`.

```ts
export type ZeroTickCommand =
  | { type: 'SET_STANCE'; stance: 'balanced' | 'defensive' | 'meditate' }
  | { type: 'QUICK_EAT'; itemId: string }
  | { type: 'DISMISS_CARD'; cardId: string };

export type ArmedSlot =
  | { kind: 'ability'; abilityId: string; targetWx: number; targetWy: number; targetEntityId?: number; isV3: boolean }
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

**Strict per-beat resolution order (ignores `lastBufferedAt`):**
1. **Interrupt & Safety Auto-Stop:** Process `cancelRequested` (`Esc`, `Space`, tap self, or mobile Stop button). Auto-clear `moveQueue` on new hostile within `ALERT_RADIUS = 5`, player HP `< 30%`, or hazard surface directly ahead.
2. **Zero-Tick Toggles:** Drain valid `zeroTickToggles` (max 1 `QUICK_EAT` per beat) before damage resolves.
3. **Primary Player Action (first match wins):**
   - `nextAction` (latest explicit directional/attack/interact/wait input)
   - `armedSlot` (for `ability`, resolve moving `targetEntityId` to its current coord before falling back to `targetWx, targetWy`; for `interact`, open the inline Dialogue Card on adjacency `dist <= 1`, which then dispatches `INTERACT_NPC` with the chosen `interactionKind`)
   - `moveQueue.shift()` (auto-target melee if stepping onto a hostile; recompute path once if blocked)
   - Passive `{ type: 'WAIT' }`
4. **AI, Combat & Surface Phase:** Run AI, resolve combat/surfaces/weather, advance `worldTick += 1` and `worldMinutes += 15`, and snapshot `prev → curr` positions for the 60fps renderer.

### 1.3 60fps Visual Interpolation, Feel & Procedural Web Audio
Shared across `GridCanvas.tsx` (2.5D) and `GridCanvas3D.tsx` (Three.js diorama):
- **Stride Interpolation:** First `24%` (`240 ms`) of the beat using cubic ease-out `e(u) = 1 - (1 - u)^3`; hard-snap whenever `|curr - prev| > 2`.
- **Combat Juice & Telegraphs:** `facing` vector, `sin(π * s)` attack lunge (`200 ms`, `0.36 * TILE_PX`), blocked bump (`120 ms`, `0.16 * TILE_PX`), `80 ms` white hit-flash, pulsing crimson ground threat outline during final `500 ms` before an enemy strike, continuous noise trauma² shake (`reducedMotion` aware).
- **Zero-Dependency Web Audio (`src/ui/audio/synthAudio.ts`):** Strictly guarded with `typeof AudioContext !== 'undefined'` (safe no-op in jsdom/Vitest). Buses: `Master ← MusicDuck ← Music`, `SFX`, `Ambience`, `UI` (squared sliders, `<= -1 dBTP`, `±1 st` pitch variation). 5 feedback tiers (Ambient, Minor, Combat `30–45 ms` visual hit-stop, Heavy/Crit `60–80 ms`, Discovery, Breakthrough).

---

## Section 2: Zero-GC Living World AI (COW Partition, Open Registries & Dual-LOD A-Life)

### 2.1 Ephemeral Scratch vs. Persisted COW State (`AoS` Unambiguous Contract)
- **Ephemeral Module-Scoped Scratch Buffers (never on `WorldState`, never serialized):**
  - `EntitySpatialIndex` (`occHead: Int16Array(512)`, `occNext: Int16Array(MAX_ENTITIES)`, `perHead: Int16Array(512)`, `perNext: Int16Array(MAX_ENTITIES)`) — rebuilt once per beat (`O(1)`).
  - IAUS consideration scratch `Float32Array(16)`.
- **Persisted Deterministic State (`WorldState` optional fields, plain JSON-safe objects/arrays, COW-cloned on write):**
  - `agentAi: (AgentAiRecord | null)[]` — sparse **Array of Structs (AoS)** matching `EntityTable.slots` indices `0..255`.
  - `smartObjects: SmartObjectRecord[]` (`MAX_LOCAL_SMART_OBJECTS = 256`).
  - `factionRelations: number[]` (row-major `NUM_FACTIONS × NUM_FACTIONS`, values `[-100, +100]`).
  - `macroActors: MacroActorRecord[]` (`MAX_MACRO_ACTORS = 64`).
- **Load/Hydration Repair:** `migrateWorldState()` recomputes every `SmartObjectRecord.reservedCount` directly from active `agentAi[].smartObjId` references and resets ephemeral `stuckTicks`/`prevGoalDist`.

### 2.2 IAUS Utility AI (`src/sim/v3/agentAi.ts`)
`AgentAiRecord` fields: `roleId: string`, `factionId: number`, `lod: 0 | 1 | 2`, drives (`hunger`, `fatigue`, `fear`, `aggression`, `greed` in `[0, 1]`), `homeWx`, `homeWy`, `activeAction`, `actionTicks`, `jobPhase`, `jobTimer`, `targetSlot`, `smartObjId`, `lastKnownWx`, `lastKnownWy`, `memoryTtl` (5 beats), `stuckTicks`, `prevGoalDist`.
- Dual-Utility Buckets (`Survival > Threat > Job/Need > Ambient`).
- Dave Mark IAUS compensation: `modFactor = 1 - 1/N`, `compensated = raw + (1 - raw) * modFactor * raw`, × `actionWeight` × `(isCurrentAction ? 1.12 : 1.0)`.
- Sidestep after 2 stalled beats; release reservation & cooldown after 4.

### 2.3 `EntityTable` ↔ `NotableNpc` & `EntityFaction` Unification
Grounded in corpus faction frequencies (sects/clans `2187`, academies/churches `534`, mortal villages/tribes/kingdoms `516`, beasts `177`, rogues/cults `20`):
- Extend `EntityFaction` in `src/sim/entities/entityTable.ts` strictly by adding `'civilian'`:
  ```ts
  export type EntityFaction = 'player' | 'civilian' | 'beast' | 'rogue' | 'sect' | 'summon';
  ```
  *(Preserves `'beast'` for all existing bloodline bonus checks in `turn.ts` and `offline.ts`.)*
- Fine-grained factions (villages, tribes, sects, academies, churches, secret cults, herbivores vs. predators) are modeled openly via **`roleId` + numeric `factionId`** into `factionRelations`.
- Add optional fields to `NotableNpc` in `src/sim/v3/npcs.ts` (whitelisted & validated in `migrate.ts` and `invariants.ts`):
  - `lastWx?: number`
  - `lastWy?: number`
  - `alive?: boolean` (defaults to `true`)
- Update `getNotableNpcBoardCoord`, `getNotableNpcAtTile`, `tickNotableNpcsOffline`, and `INTERACT_NPC` to honor `lastWx`/`lastWy` and skip `alive === false`. Add optional `notableNpcId?: string` on `EntitySlot`.
- **Capacity Eviction (Deterministic):** If `EntityTable` is full (`256`), evict the farthest non-notable LOD 1 ambient wildlife slot; tie-break by **lowest slot index**.

### 2.4 Open Data-Driven Role & Smart-Object Registries
Both registries use open string keys + `Uint32` affordance tag bitmasks (no closed enums in the AI loop):
- **`src/sim/data/v3/roles.ts` (~20+ starter roles):** Villager, Hunter, Guard, Caravan Merchant, Sect Recruiter, Outer Disciple, Inner Disciple, Sect Steward/Elder, Alchemist, Artifact Refiner, Arcane Scholar, Bloodline Warlock, Occult Investigator/Nightwatcher, Secret-Society Cultist, Tribal Shaman, Rogue Cultivator, Herbivore, Apex Predator, Spirit Beast, Ancient Hibernating Ancestor.
- **`src/sim/data/v3/smartObjects.ts` (~20+ starter Smart Objects):** Village Hearth/Inn, Herb/Berry Patch, Water Spring, Market Stall, Guard Post, Shrine/Altar, Spirit Vein, Alchemy Furnace, Scripture Pavilion, Sword-Intent Stele, Pill/Spirit Field, Formation Node, Arcane Observatory, Bloodline Pool, Fog-Port Cathedral, Tribal Totem Hearth, Auction Hall, Secret-Realm Gate, Beast Den, Corpse/Relic Cache.

---

## Section 3: Strict Progressive Discovery HUD (`DISCOVERY_FLAGS`)

### 3.1 Complete `DiscoveryFlagId` Catalog & Veteran Migration (`src/sim/v2/discovery.ts`)
Stored on `WorldState` as `discoveryFlags?: Partial<Record<DiscoveryFlagId, number>>` (maps flag ID → `worldMinutes` unlocked):

- **B1 (Pure Mortal):** `MORTAL_AWARENESS`
- **B2 (Anomaly / Rumor):** `FIRST_HARDSHIP_SKILL`, `FIRST_ANOMALY_SEEN`, `FIRST_RUMOR_HEARD`, `CAMP_LEARNED`
- **B3 (Qi & Sensing):** `QI_SENSED`, `APPRAISAL_SENSE`, `LIFESPAN_AWARE`, `EFFICIENCY_AWARE`
- **B4 (First Path & Techs):** `FIRST_MANUAL_FOUND`, `PATH_AWAKENED`, `FOUNDATION_AWARE`, `DEVIATION_RISK_KNOWN`, `COMBAT_ENGAGED`
- **B5 (Craft / Form. / Blood):** `CRAFTING_DISCOVERED`, `FORMATION_DISCOVERED`, `DIGESTION_AWARE`, `BLOODLINE_AWAKENED`
- **B6 (Map & Network):** `LOCAL_LANDMARK_FOUND`, `MAP_ACQUIRED`, `NPC_NETWORK_KNOWN`, `WORLD_ARCS_ACTIVE`
- **B7 (Upper Planes):** `ASTRAL_PERCEPTION`, `PLANE_BREACH_KNOWN`, `POWER_RANK_KNOWN`
- **B8 (Legacy):** `LEGACY_ARCHIVE_UNLOCKED`

**Exact Veteran-Save Migration Derivation (`migrateWorldState`):**
- Always set `MORTAL_AWARENESS`.
- `realmIndex >= 1` or `activePaths.length > 0` → `QI_SENSED`, `APPRAISAL_SENSE`, `LIFESPAN_AWARE`, `EFFICIENCY_AWARE`, `PATH_AWAKENED`, `FOUNDATION_AWARE`, `DEVIATION_RISK_KNOWN`, `CAMP_LEARNED`.
- `knownAbilities.length > 1` → `FIRST_MANUAL_FOUND`, `COMBAT_ENGAGED`.
- `cultivator.bloodlineId !== null` → `BLOODLINE_AWAKENED`.
- `cultivator.digestionProgress > 0` → `DIGESTION_AWARE`.
- `Object.values(protoSkills).some(s => s.xp > 0 || s.rank > 0)` → `FIRST_HARDSHIP_SKILL`.
- `activeArcs.length > 0` → `WORLD_ARCS_ACTIVE`.
- `notableNpcs.some(n => n.memories.length > 0)` → `NPC_NETWORK_KNOWN`.
- `currentPlane > 0` → `ASTRAL_PERCEPTION`, `PLANE_BREACH_KNOWN`, `POWER_RANK_KNOWN`, `MAP_ACQUIRED`.
- `legacyArchive.length > 0 || generation > 1` → `LEGACY_ARCHIVE_UNLOCKED`.

### 3.2 Beat 1 Safe Mortal Start (`createV4InitialWorldState`) & Discoverability
- Spawns inside a Guard-protected Frontier Settlement clearing (zero hostiles within `dist <= 10`).
- Pure mortal starter inventory: `wild_fruit: 2`, zero `spiritStones`, zero supernatural scrolls/abilities/paths. **`Bag` is visible in Beat 1** for mundane food/tools (`Spirit Stones` hidden until `QI_SENSED`).
- **Guaranteed Anomaly Discoverability:** Spawn a visually distinct walkable anomaly tile (*Humming Stone / Cracked Vein*) `3–5` tiles from the settlement clearing, AND widen `OBSERVE_TILE` to inspect the player's standing tile + 8 adjacent tiles (`Chebyshev dist <= 1`).
- Slice A organic unlock hooks: observing anomaly → `FIRST_ANOMALY_SEEN` + `QI_SENSED`; foraging/hunger → `FIRST_HARDSHIP_SKILL`; resting → `CAMP_LEARNED`; taking/dealing damage → `COMBAT_ENGAGED`; NPC interactions enforce `dist <= 1` proximity in the `INTERACT_NPC` handler/caller (while `getNotableNpcAtTile()` continues checking exact tile equality).

### 3.3 HUD Visibility Matrix (8 Discovery Tiers)
*(Zero locked placeholders; hardcoded `[v3]` abilities & `All (N)` removed; `Export/Import` moved to Settings modal; `protoSkills` shown only when `xp > 0 || rank > 0`.)*

| Surface / Field | B1: Pure Mortal | B2: Anomaly / Rumor | B3: Qi & Sensing | B4: First Path & Techs | B5: Craft / Form. / Blood | B6: Map & Network | B7: Upper Planes | B8: Legacy |
|---|---|---|---|---|---|---|---|---|
| **StatusBar: Realm / Power Rank** | Hidden | Hidden | Diegetic (*Initiate*) | Full Realm | Full Realm | Full Realm | + Power Rank | + Power Rank |
| **StatusBar: Weather & Time** | Season · Weather | Season · Weather | Full + Temp | Full | Full | Full | Full | Full |
| **StatusBar: Nearest Site `(Xm)`** | Hidden | Hidden | Hidden | Hidden | Hidden | Full (`MAP_ACQUIRED`) | Full | Full |
| **StatusBar: Age / Lifespan** | Age only (`16y`) | Age only | Full (`age/lifespan`) | Full | Full | Full | Full | Full |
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

## Section 4: Slow-Burn Pacing, Two-Tier Defeat & Active Seclusion Fast-Forward

### 4.1 Two-Tier Defeat & Starvation (Novel-Grounded)
Across Ch 1–200 of the 11 reference novels, survival outcomes skew strongly toward **forced retreat / grave injury (`180` mentions combined)** before **reincarnation / rebirth (`60` mentions)**:
- **Tier 1 — Grave Injury & Forced Retreat:** Falling to `hp <= 0` while healthy retreats you to shelter/camp with `hp: 1`, sets `gravelyInjuredUntilMin = worldMinutes + 30 * 1440` (30 in-world days of recuperation), `+10` instability, and drops loose unequipped spoils.
- **Tier 2 — True Death → `reincarnateIntoNextLifetime()`:** Triggered if `ageYears >= lifespanYears`, if you fall to `hp <= 0` while **already Gravely Injured**, or on catastrophic tribulation failure.
- **Starvation (`hunger === 0`):** Stamina regen drops from `8` to `3`, and player loses `-1 HP` exhaustion every `8` live beats (never silently instant-killing).

### 4.2 Active Closed-Door Seclusion Fast-Forward & Offline Compression (`stepSeclusionCompression`)
- **On-Demand Horizons:** `7 days`, `1 month`, `3 months`, `6 months`, `1 year`, or custom. Advances `worldMinutes += days * 1440` and `worldTick += days` (1 compressed tick per secluded day).
- **Per-Day Formulas:**
  - Hunger drain: `4 / day` (auto-consumes mundane food items from `inventory.items` before waking cleanly on empty rations).
  - Qi gain: `baseVeinQi * shelterMult * (1 - stagnationPenalty)`.
  - Digestion: `+6% / day`. HP & Stamina recover to full per day.
- **Shelter Tier Offline Real-Hour Caps:** `Campfire = 8h`, `Hut / Outer Quarters = 10h`, `Sanctuary Array / Cave Abode = 12h`.
- **Bottleneck Stagnation:** `seclusionStreak` increments on consecutive zero-exploration seclusions, reducing comprehension efficiency by `-25%` per streak step (floor `25%`), resetting to `0` on exploring a new tile, combat, or NPC interaction.
- **Auto-Interrupt & Lifespan Safety:** Wakes early on nearby danger, empty rations, instability threshold, bottleneck completion, or mortality warning at **`ageYears >= lifespanYears - 0.1`**; triggers `reincarnateIntoNextLifetime()` if `ageYears >= lifespanYears`.
- **Offline Boot Guard (`useWorldEngine.ts`):** Preserves `loaded.lastSavedAtMs > 0` (`AGENTS.md`); triggers `stepSeclusionCompression()` when `elapsedSec >= 60`.
- **Strict Anti-Spam:** Never rolls rare manual drops or unlocks `DISCOVERY_FLAGS` during Seclusion/Offline. Returns a concise 3–6 line **Seclusion Summary Scroll**.

---

## Section 5: Three-Layer Scalable Narrative, Dialogue & Storylet Engine

1. **Layer 1 — Storylet Deck / QBN (`src/sim/v3/storylets.ts`, `src/sim/data/narrative/storylets/*.json`):** Atomic `StoryletDef` with declarative `FactPredicate[]` (zero `eval()`), salience, cooldowns, exclusivity, and *Wildermyth*-style `cast` slots bound to `NotableNpc[]`.
2. **Layer 2 — Elan Ruskin Salience Dialogue (`src/sim/v3/dialogue.ts`, `src/sim/data/narrative/dialogue/*.json`):** Flat `FactBag` query selecting highest `criteria.length * 100 + priority`, guaranteed `isFallback: true` rules, atomic memory writes.
3. **Layer 3 — Tracery Rumors & `WorldLoreSource` Adapter (`src/sim/v3/rumors.ts`, `src/sim/data/narrative/grammars/*.json`):** Thin `WorldLoreSource` interface reads v3 `WorldHistory` in Slice C and upgrades seamlessly to Slice D's 4-Epoch `EpochScar` / `AncientRuin` / `RetellingBias`. Rumors hop between settlements (`hopCount++`) and embellish beyond `hopCount >= 2`.
- **Non-Blocking Responsive UX:** Snapshot-at-open, validate-at-commit. Desktop (`>= 640px`): non-modal Opportunity Tray (max 4 cards) + inline Dialogue Card outside central `5×5`. Mobile (`< 640px`): Opportunity Tray collapses to top-right badge (`N Events`); inline Dialogue opens as bottom sheet, collapsing to crimson `⚔ Back` chip on melee threat.
- **CI Validator (`scripts/validate-narrative.ts`):** Schema, dead-ends, fallback completeness, contradictory predicates, string-table IDs (`locales/en/*.json`), Tracery depth `<= 12`, IP/blocked-term hygiene, 1,000-query Monte Carlo fuzz.
- **Initial Content Pack:** Living Frontier Settlement + 5 walkable Gateways (*Cloud-Robe Recruiter*, *Sunken Forest Vein & Relic*, *Black-Lantern Caravan*, *Fog-Crowned Shrine*, *Bone-Carved Palisade Altar*).

---

## Section 6: Quality-First 4-Epoch 100,000-Year Worldgen & Pre-Generated Curated Worlds

### 6.1 4-Pass Pipeline (Scar-Before-Hydrology Coupling)
1. **Tectonics & Uplift** (`256×256` `Int8Array`).
2. **Epoch 0–2 Mythic Gen & Scar Stamps (`60k–100k` years ago):** `EpochScar`s, `AncientRuin`s, `MythicRelic`s (provenance + `truthSummary` vs. `biasedRumors`), hibernating Elders, `yearsAgo` descending toward `0`.
3. **Hydraulic/Thermal Erosion + 201-Bucket Priority-Flood Hydrology:** Starfall craters fill naturally with spirit lakes; sword canyons capture river gorges; 3-band latitude winds + D8 flow accumulation yield discharge-scaled rivers.
4. **Epoch 3 Modern Forward Sim (`~1,200` years):** Variable coarse ticks (`50y → 10y`) producing living factions, trade routes, lineages, relic custody wars, and grudges.

### 6.2 Cache Keying & Async Pre-Hydration Contract (Fixes Chicken-and-Egg Deadlock)
- Key `atlasCache` and `historyCache` in `src/sim/v3/worldBridge.ts` by **`${worldSeed}:${bundleId ?? 'procedural'}`**.
- Add optional `bundleId?: string` parameter to **`getOrBuildMacroAtlas(worldSeed, bundleId?)`**, **`getOrBuildWorldHistory(worldSeed, bundleId?)`**, and **`seedInitialNotableNpcs(worldSeed, bundleId?)`**, threading `state.worldBundleId` from callers.
- Add **`registerWorldBundle(worldSeed, bundleId, atlas, history)`** in `worldBridge.ts`.
- Split `src/storage/indexedDb.ts` boot into **`peekRawSaveMeta()`** (reads `{ worldSeed, worldBundleId }` from `WORLD_PRIMARY_KEY`, falling back to `WORLD_BACKUP_KEY` if primary is missing/corrupt, *before* calling `migrateWorldState`) → UI `await ensureWorldBundleLoaded(seed, bundleId)` → `migrateWorldState(raw)`.
- Add **`importWorldStringAsync(rawStr, ensureBundle)`** in `src/storage/exportImport.ts` for UI `CIRPG2:` imports (keeping synchronous `importWorldString` for legacy/procedural tests).
- **Curated Pre-Generated Worlds (`tools/world-bake/`):** Build-time offline baker (`100k–200k` droplets + deep legends) loading in `< 50 ms`; **Custom Seeds** run in a Web Worker (`1–5 s` live progress view); **Headless Tests** fall back to the fast synchronous generator (`~25–41 ms`).

---

## Section 7: Vertical-Slice Delivery Roadmap & Verification

| Slice | Scope | Primary Verification Criteria |
|---|---|---|
| **Slice A — Live Heartbeat, Feel & Progressive Mortal HUD** | `stepLiveBeat` (`1000 ms`, `worldMinutes`, `birthWorldMinutes`, `0.08` hunger drain, starvation, Two-Tier Defeat), extracted `turn.ts` combat helpers, `InputBufferState` + BFS + auto-target melee + `'WAIT'`, `ready`-gated loop & `20 s` throttled saves, 60fps ease-out stride/lunges/telegraphs/Web Audio (`AudioContext` guard), `createV4InitialWorldState`, `DISCOVERY_FLAGS` + veteran migration + Beat 1 HUD (mundane `Bag`, guaranteed anomaly + radius-1 `OBSERVE_TILE`, Settings modal, proximity NPC guard) | Unit tests for buffer priority, zero-tick caps, `lastBufferedAt` independence, reincarnation `birthWorldMinutes`, Two-Tier Defeat, flag gating & migration; all 133 existing tests stay green; UI test asserting zero Beat 1 leaks. |
| **Slice B — Living World AI, Open Registries & Frontier Settlement** | Ephemeral `EntitySpatialIndex`, COW AoS `AgentAiRecord[]`, `EntityFaction` (`'civilian'`), `NotableNpc` (`lastWx`, `lastWy`, `alive`), open `roles.ts` (~20+) & `smartObjects.ts` (~20+), `factionRelations`, Dual-LOD `MacroActorPool`, deterministic capacity eviction, populated Frontier Settlement | Headless 500-tick test confirming zero stuck stalls (`> 4` ticks), `<= 1` action switch / 4 ticks, `reservedCount` recompute on load, deterministic hashes, and `O(1)` spatial index speed. |
| **Slice C — Narrative Engine, 5 Gateways & Seclusion Fast-Forward** | `storylets.ts`, `dialogue.ts`, `rumors.ts` + `WorldLoreSource`, `scripts/validate-narrative.ts`, responsive desktop/mobile Dialogue & Opportunity UI, 5 Gateway arcs (Mortal → Stage 2–3), `stepSeclusionCompression` + lifespan/reincarnation guard + Summary Scroll | CI validator passing 1,000-query fuzz test + zero dead-ends/missing fallbacks/IP leaks; unit tests verifying Seclusion formulas, auto-interrupts, aging honesty, lifespan guard, stagnation, and zero offline flag/rare drops. |
| **Slice D — 4-Epoch 100k-Year Worldgen & Curated Pre-Gen Worlds** | Erosion + 201-bucket Priority-Flood + 3-band wind/D8 hydrology, 4-Epoch generator, `${worldSeed}:${bundleId}` cache + `peekRawSaveMeta` + `importWorldStringAsync`, `tools/world-bake/`, Web Worker custom seed flow, scar/ruin/rumor chunk projection | 200-seed headless sweep verifying zero NaNs, contiguous rivers/lakes, valid scar/ruin bounds, byte-identical determinism, `< 50 ms` curated bundle load, and reload parity check. |
