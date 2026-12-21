# Modern Game AI Beyond *Game AI Pro*: Living World, Ecology & Zero-GC Execution

> **Research Track 2** for `cultivation-idle-rpg`  
> **Scope:** Replacing the current player-centric `runEnemyTurns()` loop (`src/sim/v2/turn.ts`) with a deterministic, zero-GC, dual-LOD Utility AI + Smart Object architecture capable of running continuously on an unstoppable **1.2s live world tick** inside `EntityTable` (`MAX_ENTITIES = 256`).

---

## 1. Executive Summary & Architectural Thesis

Today, `cultivation-idle-rpg`'s non-player simulation in `src/sim/v2/turn.ts` is strictly reactive and player-tethered:
- Entities only check Manhattan distance to slot `0` (the player).
- At `dist <= 1`, non-`summon` entities attack unconditionally; at `dist <= 8`, they take a greedy 1-tile step (calling linear `getEntitySlotAt()` inside the `MAX_ENTITIES` loop — **O(N²)**); at `dist > 8`, they are frozen.

Adopt a **three-layer data-oriented hybrid** proven across *The Sims*, *Guild Wars 2*, *Horizon Zero Dawn*, *RimWorld*, and *S.T.A.L.K.E.R.*:
1. **Local Utility AI (IAUS + Dual-Utility Buckets):** Parallel typed-array drives (`Float32Array`) scored through branchless response curves, with Dave Mark's **compensation factor** and **decision momentum** to eliminate dithering.
2. **Smart Object / Smart Location Affordance Registry:** Move interaction knowledge *off* agents and *onto* world tiles/landmarks (Spirit Veins, Altars, Market Stalls, Shrines, Berry Patches, Campfires), with reservation counts so NPCs never dogpile.
3. **Dual-LOD A-Life Simulation:**
   - **LOD 0 (`<= 16` tiles):** Full Utility AI, Smart Objects, spatial-hash perception, faction-vs-faction combat.
   - **LOD 1 (`17–48` tiles):** Staggered every 3 ticks with simplified waypoint steps.
   - **LOD 2 (`> 48` tiles / unloaded):** Zero per-tile entities; compact `MacroActorPool` (`MAX_MACRO_ACTORS = 64`) updated probabilistically every 8 ticks.

At a **1.0–1.2s tick**, 256 fully evaluated Utility AI agents using typed arrays run in **`< 0.1 ms`** per tick with zero heap allocations.

---

## 2. State of the Art Survey (*Game AI Pro* + Post-2017 Advances)

- **Utility Theory Basics:** David "Rez" Graham (*Game AI Pro* Vol. 1, Ch. 9) — [gameaipro.com](https://www.gameaipro.com/)
- **IAUS & Response Curves:** Dave Mark & Mike Lewis, *"Building a Better Centaur: AI at Massive Scale"* (GDC 2015) — [GDC Vault](https://www.gdcvault.com/play/1021848/Building-a-Better-Centaur-AI)
  - Compensation factor:
    $$\text{modFactor} = 1 - \frac{1}{N}, \quad \text{raw} = \prod c_i, \quad \text{compensated} = \text{raw} + (1 - \text{raw}) \cdot \text{modFactor} \cdot \text{raw}$$
  - Multiply by `actionWeight * (isCurrentAction ? 1.12 : 1.0)` for momentum; early-out on `0` veto.
- **Dual-Utility Buckets:** Kevin Dill (*Game AI Pro*) — Survival > Threat > Job/Need > Ambient.
- **Consideration Tuning:** Mike Lewis (*Game AI Pro 3*, Ch. 13) — keep axes orthogonal and readable.
- **Smart Objects & Locations:** Hendrik Skubch (*Game AI Pro 3*); *The Sims*, *Fable*, *Final Fantasy XV* — attach affordances to objects/tiles, not NPCs.
- **HTN Planners:** Troy Humphreys (*Game AI Pro* Vol. 1, Ch. 12); Guerrilla Games (*Horizon Zero Dawn*, [GDC Vault](https://www.gdcvault.com/play/1024056/Beyond-Killzone-Creating-New-AI)) — borrow fixed-step compound task decomposition as lightweight job drivers.
- **Post-2017 Living World:**
  - ***RimWorld* (ThinkTrees → JobDrivers → Toils):** `jobKind + jobPhase + jobTimer + target` in typed arrays gives multi-tick continuity with zero closures.
  - ***S.T.A.L.K.E.R.* A-Life:** Online bubble vs. Offline macro simulation preserving wounds/goals across chunk load/unload.
  - ***Caves of Qud* Faction Opinion Matrix:** `Int8Array(NUM_FACTIONS * NUM_FACTIONS)` in `[-100, +100]` unlocks emergent three-way scenes (predator chases herbivore near village; guard intervenes; rogue ambushes both).
  - ***Red Dead Redemption 2* (Tobias Kleanthous, GDC 2021):** [GDC Vault](https://www.gdcvault.com/play/1027119/AI-Summit-Making-the-Believable) — staged reaction delays and non-omniscient perception.

---

## 3. Concrete Zero-GC TypeScript Architecture

```ts
export const HASH_BUCKETS = 512;
export const HASH_MASK = HASH_BUCKETS - 1;

export interface EntitySpatialIndex {
  occHead: Int16Array; // 1-tile exact occupancy hash
  occNext: Int16Array;
  perHead: Int16Array; // 4-tile perception hash
  perNext: Int16Array;
}

export const enum AgentArchetype {
  Player = 0, Villager = 1, Guard = 2, Merchant = 3,
  Recruiter = 4, Herbivore = 5, Predator = 6, RogueCultivator = 7,
}

export const enum ActionId {
  Idle = 0, FleeThreat = 1, AttackTarget = 2, SeekFood = 3,
  SeekRest = 4, WorkSmartObject = 5, PatrolHome = 6,
  TradeOrGreet = 7, InvestigateNoise = 8, Cultivate = 9,
}

export const enum SmartObjKind {
  SpiritVein = 0, BerryPatch = 1, WaterSource = 2, MarketStall = 3,
  ShrineOrAltar = 4, CampfireOrInn = 5, GuardPost = 6, CorpseOrLoot = 7,
}

export interface AgentAiState {
  archetype: Uint8Array;
  factionId: Uint8Array;
  lod: Uint8Array;
  hunger: Float32Array;
  fatigue: Float32Array;
  fear: Float32Array;
  aggression: Float32Array;
  greed: Float32Array;
  homeWx: Int32Array;
  homeWy: Int32Array;
  activeAction: Uint8Array;
  actionTicks: Uint16Array;
  jobPhase: Uint8Array;
  jobTimer: Uint8Array;
  targetSlot: Int16Array;
  smartObjId: Int16Array;
  lastKnownWx: Int32Array;
  lastKnownWy: Int32Array;
  memoryTtl: Uint8Array;
  stuckTicks: Uint8Array;
  prevGoalDist: Uint16Array;
}

export interface SmartObjectRegistry {
  count: number;
  kind: Uint8Array;
  wx: Int32Array;
  wy: Int32Array;
  capacity: Uint8Array;
  reservedCount: Uint8Array;
  gainHunger: Float32Array;
  gainFatigue: Float32Array;
  gainQi: Float32Array;
  gainGreed: Float32Array;
  durationTicks: Uint8Array;
  charges: Uint8Array;
  maxCharges: Uint8Array;
  regenTicks: Uint16Array;
  regenAccum: Uint16Array;
}

export interface MacroActorPool {
  count: number;
  archetype: Uint8Array;
  factionId: Uint8Array;
  wx: Int32Array;
  wy: Int32Array;
  goalWx: Int32Array;
  goalWy: Int32Array;
  hpRatio: Float32Array;
  powerTier: Float32Array;
  routeId: Uint16Array;
  nextEvalTick: Uint32Array;
}
```

---

## 4. Wild & Village Behavior Matrix

| Archetype | Faction | Primary Drives | Threat / Flee Rule | Preferred Smart Objects | Offline Macro Role |
|---|---|---|---|---|---|
| **Villager** | `village` | Hunger, Fatigue, Social | Flee hostile ≤ 6 tiles | `BerryPatch`, `MarketStall`, `ShrineOrAltar`, `CampfireOrInn` | Anchored to village |
| **Guard** | `village` | Duty, Aggression (def.) | Intercept hostile ≤ 9; retreat < 20% HP | `GuardPost`, `CampfireOrInn` | Patrols village border |
| **Merchant** | `village` | Greed, Fatigue | Flee behind Guard | `MarketStall`, `CampfireOrInn` | Travels caravan routes |
| **Recruiter** | `sect` | Duty, Qi | Neutral; flee strong beasts | `ShrineOrAltar`, `MarketStall`, `SpiritVein` | Visits settlements |
| **Herbivore** | `herbivore` | Hunger, Fear | Bolt from predator/player/rogue ≤ 6 | `BerryPatch`, `WaterSource` | Drifts between grazing zones |
| **Predator** | `predator` | Hunger, Aggression | Hunt prey (`hunger > 0.35`); flee < 25% HP | `CorpseOrLoot`, `WaterSource` | Thins herbivore herds |
| **Rogue Cultivator** | `rogue` | Greed, Qi, Aggression | Ambush weak targets; flee strong guards | `SpiritVein`, `CorpseOrLoot`, `CampfireOrInn` | Roams ambush routes |

---

## 5. Failure Modes & Guards
- **Thrashing:** `+12%` momentum bonus, `actionTicks >= 2` dwell (bypassed by Survival), chase/disengage hysteresis (`8` vs `12`).
- **Stuck agents:** Sidestep after 2 stalled ticks; release reservation & cooldown after 4 ticks.
- **Dogpiling:** Strict `reservedCount < capacity` check + release on death/despawn.
- **O(N²) scans:** `EntitySpatialIndex` rebuilt once per tick.
- **Omniscience:** `lastKnownWx/Wy` + `memoryTtl` (5 ticks).
- **Non-determinism:** Strict `slotIndex` order + `nextUint32` RNG only.

---

## 6. Phased Rollout
1. **Phase 1:** `EntitySpatialIndex` + `stuckTicks`/sidestep + `lastKnown` memory.
2. **Phase 2:** `FactionOpinionMatrix` + `AgentAiState` + IAUS Utility AI replacing `runEnemyTurns()`.
3. **Phase 3:** `SmartObjectRegistry` + village/wildlife archetypes (`Villager`, `Guard`, `Merchant`, `Recruiter`, `Herbivore`, `Predator`).
4. **Phase 4:** `MacroActorPool` A-Life materialize/dematerialize across chunks.
