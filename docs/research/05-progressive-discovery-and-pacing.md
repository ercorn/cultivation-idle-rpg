# Research Track 5: Progressive Discovery & Idle-RPG Pacing

> **Target Repo:** `/home/ercnard/projects/github.com/ercorn/cultivation-idle-rpg`  
> **Scope:** Progressive UI disclosure, Beat 1 immersion audit, `DISCOVERY_FLAGS` state tree, HUD Visibility Matrix, and Secluded Meditation / Offline Living World pacing rules.

---

## 1. Executive Summary & Core Diagnosis

Right now, `cultivation-idle-rpg` has the architecture of a deep, multi-plane cultivation simulation, **but its HUD greets a Beat 1 pure mortal with the control panel of an immortal sect elder.** The moment a player spawns, they are shown Qi caps, Power Rank numbers, planar shift buttons (`P0`–`P4`), `Bloodline`, `Astral Layer`, `Digestion`, `Cognitive Stability`, raw entity `ATK/DEF`, and every `ABILITIES_V3` ability in the entire repository.

**The core design fix is twofold:**
1. **The UI *is* the cultivation journey.** Every new bar, tab, number, and verb must be *earned in fiction* and gated behind explicit `DISCOVERY_FLAGS` on `WorldState`.
2. **Separate active discovery from secluded accumulation.** Active play drives **exploration, breakthroughs, anomalies, relationships, and flag unlocks**. Secluded meditation and offline progression drive **stat maturation, passive digestion, resource steadying, and living-world drift**—capped and aged so idle time creates tension and returning stories rather than inflating drops.

---

## 2. Exact UX Audit of Current HUD (Beat 1 Immersion Leaks)

### 2.1 `StatusBar.tsx`
- `realm.name` (lines 40–42): Cultivation realm label exposed prematurely.
- `Power Rank #...` (lines 43–45): Meta-math rank leaked before player knows what cultivation is.
- `region.nearestSite.name ({regionDist}m)` (lines 49–53): Free GPS radar on Beat 1 before exploration/map acquisition.
- `Age / lifespanYears` (lines 57–61): Exposes longevity ceiling on Beat 1.
- `Turn {world.worldTick}` (lines 62–64): Exposes raw simulation tick counter instead of diegetic time.
- `Qi {qi}/{qiCap}` (line 70): Hard Beat 1 spoiler.
- `eff%` (lines 76–80): Raw developer shorthand instead of diegetic fatigue states.
- `Comp / Inst` (lines 86–90): Exposes comprehension/instability before meditation or Qi deviation exists.

### 2.2 `ActionBar.tsx`
- `Move`, `[Action]`, `[Swift]` (lines 30–39): Tactical jargon shown before combat occurs.
- `Set Camp` (lines 112–118): Exposed before shelter/seclusion is discovered.
- Hardcoded `meridian_sword_arc` / `crimson_sovereign_fist` with literal `[v3]` dev tags (lines 150–198): **Severe leak** that destroys the thrill of discovering a first technique.

### 2.3 `Drawers.tsx`
- All 4 tabs always visible (`Skills`, `Bag`, `Camp`, `Chronicle`).
- 10-stat cultivation grid (`Foundation %`, `Body Stage /4`, `Bloodline`, `Digestion %`, `Grade`, `Stability %`, `Astral Layer`, `Power Tier /10.0`, `Generation #`, `Plane`) dumped immediately.
- `World Map` & `P0`–`P4` plane-shift buttons accessible on Turn 0.
- `All (N)` developer ability filter exposing all 42 abilities.
- `Spirit Stones`, `Active Offline`, remote global `greet/gift/trade/spar` buttons on Notable Figures, and raw `CIRPG2:` export strings inline in `Chronicle`.

### 2.4 `InspectorPane.tsx`
- Cultivation-prefixed terrain names (`Spirit Grass`, `Spirit Vein`, `Dao Altar`, `Sanctuary Array`) before Qi sensing.
- Raw `(wx, wy)`, `Elev`, `Qi {qiDensity}`, entity `HP/ATK/DEF/intent`, and NPC `powerTier/favor/grudge` exposed on Turn 0.

---

## 3. Case Study Synthesis

- ***A Dark Room* (Doublespeak Games, 2013):** *The UI is the narrative.* Starts with a single button and text log; systems appear only when in-fiction events force them into existence.
  - Sources: https://www.gamedeveloper.com/design/the-minimalist-narrative-of-a-dark-room · https://www.gdcvault.com/play/1020776/A-Dark-Room
- ***Theory of Magic* (*Arcanum*):** Physical catalysts ("Source" items) unlock concepts; tabs stay hidden until earned.
  - Sources: https://mathiashjelm.gitlab.io/arcanum/ · https://arcanum.miraheze.org/wiki/Main_Page
- ***Proto23*:** Learning by doing & suffering (*Famine*, *Endurance*); keep the mechanic but reveal skills only once `xp > 0 || rank > 0`.
  - Sources: https://proto23.github.io/ · https://www.incrementaldb.com/game/proto23
- ***Amazing Cultivation Simulator*:** Brilliant deep Xianxia mechanics harmed by front-loaded spreadsheet UI. Our goal is to keep that depth hidden behind discovery curtains.
  - Source: https://steamcommunity.com/app/955900/guides/
- ***Kittens Game* & *Melvor Idle*:** Clean dynamic tab mounting—late-game tabs do not exist in the DOM on Day 1.
  - Source: https://kittensgame.com/

---

## 4. Concrete Discovery Flag Tree (`DISCOVERY_FLAGS`)

Store `discoveryFlags: Partial<Record<DiscoveryFlagId, number>>` (flag ID → `worldTick` unlocked) on `WorldState`:

```ts
export const DISCOVERY_FLAGS = {
  // Beat 1: Pure Mortal
  MORTAL_AWARENESS: 'mortal_awareness',

  // Beat 2: First Anomaly / Rumor (event-gated — never rushed by a timer)
  FIRST_HARDSHIP_SKILL: 'first_hardship_skill',
  ITEM_HELD: 'item_held',
  FIRST_ANOMALY_SEEN: 'first_anomaly_seen',
  FIRST_RUMOR_HEARD: 'first_rumor_heard',
  CAMP_LEARNED: 'camp_learned',

  // Beat 3: Qi & Sensing (earned after groundwork / Gateway access)
  QI_SENSED: 'qi_sensed',
  APPRAISAL_SENSE: 'appraisal_sense',
  LIFESPAN_AWARE: 'lifespan_aware',
  EFFICIENCY_AWARE: 'efficiency_aware',

  // Beat 4: First Path & Techniques (earned via chores, study & first Seclusion)
  FIRST_MANUAL_FOUND: 'first_manual_found',
  PATH_AWAKENED: 'path_awakened',
  FOUNDATION_AWARE: 'foundation_aware',
  DEVIATION_RISK_KNOWN: 'deviation_risk_known',
  COMBAT_ENGAGED: 'combat_engaged',

  // Beat 5: Alchemy / Crafting / Formations (mid-early cultivator)
  CRAFTING_DISCOVERED: 'crafting_discovered',
  FORMATION_DISCOVERED: 'formation_discovered',
  DIGESTION_AWARE: 'digestion_aware',
  BLOODLINE_AWAKENED: 'bloodline_awakened',

  // Beat 6: Regional & World Map (established Stage 2–3 cultivator)
  LOCAL_LANDMARK_FOUND: 'local_landmark_found',
  MAP_ACQUIRED: 'map_acquired',
  NPC_NETWORK_KNOWN: 'npc_network_known',
  WORLD_ARCS_ACTIVE: 'world_arcs_active',

  // Beat 7: Upper Planes (Late Game)
  ASTRAL_PERCEPTION: 'astral_perception',
  PLANE_BREACH_KNOWN: 'plane_breach_known',
  POWER_RANK_KNOWN: 'power_rank_known',

  // Beat 8: Legacy / Reincarnation
  LEGACY_ARCHIVE_UNLOCKED: 'legacy_archive_unlocked',
} as const;

export type DiscoveryFlagId = (typeof DISCOVERY_FLAGS)[keyof typeof DISCOVERY_FLAGS];
```

**Unlock Rules:**
- Every unlock emits a single diegetic `Chronicle` entry and a subtle 1-time highlight pulse on the newly revealed HUD element (no modal spam).
- **Never render locked placeholders** for Beat 3+ systems (`Qi: LOCKED`, `P1 [LOCKED]`)—absent from the DOM until earned.
- Remove hardcoded `[v3]` abilities and `All (N)` filter from the player HUD; show only learned/earned skills and techniques.

---

## 5. HUD Visibility Matrix (Summary)

| Surface / Field | B1: Pure Mortal | B2: Anomaly | B3: Qi & Sensing | B4: First Path | B6: Map & Network | B7–B8: Planes & Legacy |
|---|---|---|---|---|---|---|
| **StatusBar: Qi / `eff%`** | Hidden | Hidden | Full | Full | Full | Full |
| **StatusBar: Age / Lifespan** | Age only | Age only | Full | Full | Full | Full |
| **StatusBar: Nearest Site / Power Rank** | Hidden | Hidden | Hidden | Hidden | Site + dist | Full + Rank |
| **StatusBar: `Comp / Inst`** | Hidden | Hidden | Hidden | Full | Full | Full |
| **ActionBar: `Forage` / `Observe`** | Full | Full | Full | Full | Full | Full |
| **ActionBar: `Set Camp`** | Hidden | Full | Full | Full | Full | Full |
| **ActionBar: Abilities** | Hidden | Hidden | Hidden | Learned only | Learned only | Learned only |
| **Inspector: Terrain / Stats** | Mundane names | + Intent | Full Qi / rough tier | Full | Full | Full |
| **Drawers: Tabs** | `Chronicle` | + `Bag`, `Camp` | + `Skills` (earned) | + Paths/Techs | + `World Map`, Met NPCs | + Discovered Planes, Legacy |
| **Export / Import (`CIRPG2:`)** | Settings Menu | Settings Menu | Settings Menu | Settings Menu | Settings Menu | Settings Menu |

---

## 6. Secluded Meditation, Fast-Forward & Offline Living World Rules

- **Novel-Authentic Slow Progression (No Artificial Rush):** Reaching Stage 2–3 of an initial cultivation realm should take **months to several in-world years**, matching the Chapters 1–100 timescale across all 11 reference novels. Milestones are strictly **event- and preparation-gated**, never hurried by arbitrary minute timers.
- **Active Closed-Door Seclusion Fast-Forward:** When safe (hut, camp, outer-sect quarters, or cave abode), the player can actively choose a **Seclusion duration** (`7 days`, `1 month`, `3 months`, `half a year`, `1 year`, or custom horizon) to **fast-forward simulation time on demand**. Fast-forwarding runs compressed world ticks: your cultivator absorbs Qi, digests pills, or works through a bottleneck while aging honestly, consuming rations/stability, and letting NPCs, rivals, sects, weather, and world arcs advance outside. Seclusion auto-pauses cleanly on danger, resource depletion, instability spikes, or bottleneck completion.
- **Active vs. Offline Efficiency Ratio:** Active play yields ~2×–3× more value per real-time unit. **Offline seclusion never rolls rare manual drops or unlocks `DISCOVERY_FLAGS`**—those strictly require active exploration/encounters.
- **Seclusion Cap & Aging:** Cap offline resolution (e.g., 8–12 real-world hours scaled to sanctuary tier) and advance `ageYears` honestly so breakthroughs carry real mortality tension. Excess time converts into modest banked Mental Clarity rather than unbalancing skips.
- **Seclusion Summary Scroll:** Returning from either active fast-forward or offline seclusion displays a concise 3–6 line narrative scroll (Internal Shift + 1–2 World Drift beats + 1 clear hook back into active play)—never a dry spreadsheet dump.
- **Bottleneck Stagnation:** Consecutive zero-exploration seclusions yield diminishing comprehension gains, resetting once the player explores, fights, or interacts with NPCs.
