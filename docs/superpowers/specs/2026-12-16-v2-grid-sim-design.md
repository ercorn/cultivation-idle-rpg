# Cultivation Grid Sim (v2) — Design Specification

**Date:** 2026-12-16  
**Status:** Draft for Review  
**Supersedes:** [2026-12-05-cultivation-idle-rpg-design.md](./2026-12-05-cultivation-idle-rpg-design.md) (v1 menu-based idle prototype)  
**Reference Notes:** [cultivation-novels-reference.md](../../notes/cultivation-novels-reference.md)

---

## 1. Vision & Core Pillars

A data-oriented, turn-based **Grid Roguelike + Tactical CRPG + Living World Sim** set in a unified Xianxia & eldritch-progression universe. Draws inspiration from *Rogue / Caves of Qud / Dwarf Fortress*, *Divinity: Original Sin 2 / Baldur's Gate 3*, *Chess / Duelyst / Pokémon*, *Proto23*, and 11 cultivation novels (*ISSTH, A Will Eternal, Nine Transformations of the True Spirit, Warlock of the Magus World, Pursuit of the Truth, Sovereign of the Three Realms, Spirit Realm, Throne of Magical Arcana, Lord of All Realms, Ancient Godly Monarch, Lord of the Mysteries*).

### Core Pillars
1. **Everything Is Technically Possible, Not Arbitrarily Gated:** The full ruleset (Action + Bonus/Swift Action + Movement, elevation, knockback, Qi surfaces, elemental reactions, Fog-of-War, high-realm anomalies) is live from Tick 1. You are constrained only by what your character has actually **discovered, learned, forged, and physically refined** (knowledge, materials, Stamina/`eff%`, Qi, Comprehension, relationships)—never by artificial level-unlock walls.
2. **Mortal Survival & Granular *Proto23* Skilling:** You start as an insignificant mortal (absurdly low Power Rank) managing **Stamina, Hunger, Efficiency (`eff%`), and Gear Durability (`dp`)**. Every repeated action and hardship (*Walking, Fasting, Storm Endurance, Unarmed, Observation*) levels granular skills and perks. Background cultivation practices (*Qi Breathing, 5-Part Body Tempering, Alchemy, Bloodline Synthesis, Pathway Digestion*) must be **discovered** in the world before they can be practiced at camp.
3. **Unbounded Chunked Persistent World:** The world is a continuous `(wx, wy)` coordinate space partitioned into `32×32` deterministic chunks—no fixed map size; the viewport renders whatever camera window fits the screen.
4. **Causal Living World Sim ("Life Goes On"):** Offline time does **not** crank up drop/XP multipliers. Your cultivator stays anchored at camp while a realistic-but-simple base weather model (**Temperature, Moisture, Wind**) and **causal macro-events** (beast migrations, faction clashes, Spirit Vein ruptures, distant high-realm battles creating shockwaves/storms) advance the world and populate a **"While You Meditated" Chronicle** with map leads.
5. **Handmade / Ryan Fleury / TigerStyle Architecture:** Zero OOP hierarchies or scattered observers. Flat `TypedArray` chunk buffers, flat `EntityTable` with integer slots, pure `src/sim/` with embedded `XorShift32` RNG, explicit `assertSim` invariants, and data-driven content tables so future novel timelines, abilities, and plotlines plug in cleanly.

---

## 2. Tech Stack & Repository Structure

* **Frontend & PWA:** Vite 7 + React 19 + TypeScript (strict) + Tailwind CSS v4 + `vite-plugin-pwa`, deployed to GitHub Pages (`dist/`).
* **Simulation Core (`src/sim/`):** Zero DOM, React, `Math.random`, or `Date.now` imports.
* **Persistence (`src/storage/`):** Transactional IndexedDB (`cultivation_save_primary`, `cultivation_save_staging`, `cultivation_save_backup`) + `CIRPG2:` Base64/JSON export/import.

```text
src/
  sim/
    rng.ts              # Pure XorShift32(rngState)
    invariants.ts       # TigerStyle assertSim() & validateWorldState()
    world/
      chunk.ts          # 32x32 TypedArray WorldChunk + deterministic (worldSeed, cx, cy) generator
      los.ts            # Bresenham / shadowcasting Line-of-Sight & elevation check
      weather.ts        # Regional Temperature/Moisture/Wind + causal anomaly fronts
      surfaces.ts       # Data-driven Qi/elemental surface ticks & reaction matrix
    entities/
      entityTable.ts    # Flat fixed-slot EntityTable (player, beasts, NPCs, summons/puppets)
      skills.ts         # Granular Proto23 repetition skills & discovered practices
      abilities.ts      # Action + Swift Action abilities (physical, Gongfa, Innate, Items)
    sim/
      state.ts          # Flat WorldState (version: 2), sparse dirtyChunks, Chronicle
      turn.ts           # Strict turn-based player & AI resolution (intent, combat, reactions)
      offline.ts        # Sanctuary camp practice + offline macro-world sim
    data/
      realms.ts         # Mortal -> Essence realms + Comprehension gating
      biomes.ts         # Biome generation weights & causal landmark templates
      surfaces.ts       # Surface & Reaction combo table
      abilities.ts      # Starter improvisations -> discoverable novel scriptures/arts
      items.ts          # Food, materials, gear with durability (dp), pills, scrolls
    migrate.ts          # v1/v2 schema checks & migrations
  storage/
    indexedDb.ts        # Transactional staged persistence + write queue
    exportImport.ts     # CIRPG2: UTF-8 Base64 export/import
  ui/
    canvas/
      GridCanvas.tsx    # Responsive DPR-scaled Canvas2D camera, fog, surfaces, intents
    components/
      StatusBar.tsx     # Power Rank, Realm, HP, Stamina/eff%, Qi, Comprehension, Age
      ActionBar.tsx     # Context-sensitive Action / Swift Action / Item / Wait bar
      InspectorPane.tsx # Tile, surface, elevation, and enemy intent/stats inspector
      Drawers.tsx       # Proto23 Skills, Bag/Durability, Camp Practices, Chronicle
    App.tsx             # Single-screen desktop/mobile layout
```

---

## 3. Data-Oriented World & Entity Model

### 3.1 `32×32` `WorldChunk` Typed Arrays
Each chunk `(cx, cy)` (`1024` tiles, index `ly * 32 + lx`) stores:
* `terrain: Uint8Array` (`0=Grass`, `1=Dirt`, `2=StoneWall`, `3=Water`, `4=Tree`, `5=SpiritVein`, `6=RuinFloor`, `7=Altar`, `8=CampArray`)
* `elevation: Int8Array` (`-2..+4` for High Ground bonuses & impassable cliffs)
* `surface: Uint8Array` (`0=None`, `1=Fire`, `2=OilMiasma`, `3=SpiritWater`, `4=Frost`, `5=LightningField`, `6=BloodPool`, `7=MistFog`)
* `surfaceTtl: Uint8Array` (turns remaining; `255` = permanent/terrain-fed)
* `qiDensity: Uint8Array` (`0..255` ambient Qi, shifted by veins & causal world events)
* `visibility: Uint8Array` (`0=Unexplored`, `1=Explored`, `2=Visible`)

Only chunks mutated from their procedural `(worldSeed, cx, cy)` baseline are stored in `dirtyChunks` on save.

### 3.2 Flat `EntityTable`
Fixed-capacity table (`MAX_ENTITIES = 256` active in nearby simulation radius) with flat arrays/records:
* Slot `0` is always the Player.
* Fields per active slot: `id`, `kind`, `faction` (`player | beast | rogue | sect | summon`), `wx`, `wy`, `hp`, `maxHp`, `qi`, `qiCap`, `stamina`, `maxStamina`, `atk`, `def`, `speed`, `statusMask` (bitflags: Burning, Wet, Shocked, Chilled, Obscured, Wounded), `intent` (`{ kind, targetWx, targetWy, label }`), `ownerSlot` (for Sword Spirits, Totems, *LoTM* Marionettes).

---

## 4. Living World Sim, Causal Weather & *Proto23* Progression

### 4.1 Survival & Granular Skills (*Proto23*)
* **Stamina & Efficiency (`eff%`):** Moving, attacking, and forcing untrained maneuvers spend Stamina. When Stamina drops low, `eff%` scales down (`100%` down to `25%`), reducing damage and meditation/work speed until you eat, rest, or train *Famine / Endurance*.
* **Gear Durability (`dp`):** Weapons and armor degrade with use; at `0 dp`, effectiveness drops sharply until repaired or replaced.
* **Repetition Skills:** Every action increments granular skill XP (`Walking`, `Unarmed`, `Blade`, `Foraging`, `Fasting`, `ColdEndurance`, `RainEndurance`, `Observation`). Crossing thresholds grants small permanent perks.
* **Discovered Camp Practices:** You start knowing only **Rest** and **Forage**. Finding scriptures, mentors, or surviving trials unlocks **Qi Breathing**, **Body Tempering**, **Alchemy**, **Bloodline Purification**, and **Pathway Digestion** as camp practices.

### 4.2 Realistic Base Weather + Causal Anomalies
* **Base Weather:** Deterministic regional fields of `temperatureC`, `moisture` (`0..100`), and `windDir/Speed` produce `Clear`, `Overcast`, `Rain`, `Fog`, `Frost`, or `Heatwave`. Rain wets exposed tiles (`SpiritWater`); wind pushes `Fire` and `MistFog` across tiles.
* **Causal Anomalies:** High-impact phenomena (*Tribulation Stormfront, Spirit Tide, Blood-Moon Aftermath*) are spawned by **real world causes** (a high-realm entity clashing/breaking through `N` chunks away, or a sealed Forbidden Zone). Early-game players experience distant thunder, fleeing beasts, or sudden Qi spikes logged in the **Chronicle** with direction/coordinates rather than fighting entities above their reach.

### 4.3 Offline Simulation (`stepWorldOffline`)
* Player remains anchored at their **Sanctuary Camp** `(campWx, campWy)` performing their selected discovered practice (or Resting/Foraging).
* Offline steps advance world time (`worldTick`), move weather fronts, migrate/resolve off-screen NPC/beast encounters in nearby chunks, and append notable leads to the **Chronicle** (`"While You Meditated"`).

---

## 5. Tactical Grid Combat & Ruleset

* **Always-Live Action Economy:** Every actor turn grants **Movement** + **Main Action** + **Swift/Bonus Action** (plus **Free/Innate** bloodline triggers when known).
* **Positioning & Physics:**
  * **Elevation:** Attacking from higher `elevation` grants `+20%` damage and `+1` range.
  * **Flanking:** Attacking a target adjacent to another ally/summon grants bonus accuracy/crit.
  * **Knockback:** Pushing an enemy into a `StoneWall` deals bonus impact damage; pushing into `Fire`/`LightningField` triggers surface effects.
* **Surface Reaction Matrix (Data-Driven):**
  * `Fire + OilMiasma` → **Detonation** (AoE burst + clears miasma)
  * `Lightning + SpiritWater` → **Chain Shock** (arcs across connected wet tiles)
  * `Fire + Frost` → **Steam Cloud** (`MistFog` blocking LoS)
  * `BloodPool` → Boosts *Berserker / Bloodline* arts inside the tile
* **Comprehension & Qi Deviation:** Attempting/forcing cultivation breakthroughs or high-tier arts without matching **Comprehension** spikes `instability`, risking Qi Deviation wounds rather than hard-locking you from trying.

---

## 6. Phased Rollout

* **Phase 1 (v2 Core Grid & Living Sim):**
  1. `32×32` deterministic `WorldChunk` generator + `dirtyChunks` + LoS + Base Weather.
  2. `EntityTable` + Turn-Based Grid Loop (Movement, Action, Swift Action, Knockback, Elevation, Surface Reactions, Telegraphed AI Intents).
  3. *Proto23* survival (`Stamina`, `eff%`, `Hunger`, `dp` durability, granular repetition skills) + Sanctuary Camp + Discoverable Practices + Offline Macro-World Sim & Chronicle.
  4. Responsive Canvas2D Camera + Single-Screen Mobile/Desktop HUD + `CIRPG2:` IndexedDB persistence.
* **Phase 2 (Deep Cultivation Subsystems & Novel Lore):**
  * Full 5-Part Body Tempering, Bloodline Synthesis & Transformations, *LoTM* Pathways & Marionettes, *AGM* Astral Gates, Cognitive Domains, and structured novel timeline/event modules.
