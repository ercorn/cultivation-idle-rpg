# Cultivation Idle RPG — Design Specification

**Date:** 2026-12-05  
**Status:** Draft for Review  
**Reference Notes:** [cultivation-novels-reference.md](../../notes/cultivation-novels-reference.md)

---

## 1. Vision & Core Pillars

A long-form Chinese Xianxia & eldritch-progression idle RPG designed for seamless play across desktop browser and mobile (PWA). Inspired by *I Shall Seal The Heavens*, *A Will Eternal*, *Nine Transformations of the True Spirit*, *Warlock of the Magus World*, *Pursuit of the Truth*, *Sovereign of the Three Realms*, *Spirit Realm*, *Throne of Magical Arcana*, *Lord of All Realms*, *Ancient Godly Monarch*, and *Lord of the Mysteries*.

### Core Pillars
1. **Comprehension-Gated Cultivation:** Raw Qi and pills alone cannot force immortality. Every major realm, Bloodline transition, and Pathway Sequence requires matching **Comprehension (Dao/Arcana Insight)** to stabilize the cultivator's **Cognitive Domain / Dao Heart**. Forcing power without understanding builds **Qi Deviation / Instability**, risking Foundation damage or Cognitive Collapse.
2. **All World Systems Real & Discoverable:** Foundation Quality (*ISSTH*), 5-Part Body Tempering (*A Will Eternal*), Bloodline Synthesis (*Warlock / Nine Transformations*), Pathway Digestion (*LoTM*), and Astral Gates & Constellations (*AGM*) all exist as fleshed-out, optional/discoverable subsystems—not forced on every build.
3. **Hybrid Idle + Tactical Loop:** Routine meditation, study, alchemy, and cleared-realm farming run deterministically idle and offline. Secret Realms and Heavenly Tribulations play out on branching node maps with tactical turn-based combat.
4. **Harsh Setbacks + Optional Samsara:** Defeat, Tribulation failure, or Qi Deviation wounds your Foundation/Meridians and costs Lifespan rather than wiping progress. Running out of Lifespan (or voluntarily abandoning a ruined Foundation) triggers **Samsara**, carrying forward permanent **Dao Insights** and world discoveries.
5. **Handmade / TigerStyle Simulation:** Pure TypeScript simulation core (`src/sim/`) with flat serializable state, embedded seeded `XorShift32` RNG, zero UI dependencies, and explicit runtime/test invariants.

---

## 2. Tech Stack & Repository Structure

* **Frontend & PWA:** Vite + React + TypeScript + Tailwind CSS v4 (`vite-plugin-pwa` for installable offline mobile/desktop play).
* **Simulation Core (`src/sim/`):** Zero-dependency pure TypeScript. No `Date.now()`, `Math.random()`, DOM, or React imports inside `src/sim/`.
* **Persistence (`src/storage/`):** Local-first transactional IndexedDB (`cultivation_save_primary`, `cultivation_save_staging`, `cultivation_save_backup`) plus Base64/JSON save export & import. (Cloud sync via lightweight auth/API is a post-MVP milestone enabled by the flat versioned `GameState`.)
* **Testing (`tests/sim/`):** Vitest for deterministic simulation tests, offline catch-up equivalence, save migration round-trips, and combat/tribulation edge cases.

```text
src/
  sim/
    state.ts          # Flat GameState, version constant, initial state factory
    rng.ts            # Pure Xorshift32(rngState) -> [nextRngState, uint32]
    invariants.ts     # TigerStyle assert() & validateGameState(state)
    data/             # Flat read-only tables: realms, bodyVolumes, bloodlines, pathways, astralSouls, realmsMap, items
    tick.ts           # tick(state, dtSeconds) - fixed/bounded-step idle & aging
    dispatch.ts       # dispatch(state, action) - all player actions
    combat.ts         # Turn-based combat, Tribulations, gambit auto-resolve
    expedition.ts     # Deterministic Secret Realm node-map generator & stepper
    migrate.ts        # Schema version migrations
  storage/
    indexedDb.ts      # Transactional staging -> primary -> backup save/load
    exportImport.ts   # Versioned Base64/JSON string export & import
  ui/
    App.tsx           # Responsive Ink-Wash & Eldritch Parchment shell
    components/       # HeaderStrip, BottomNav, Sidebar, Meridian/Constellation views, CombatArena
    tabs/             # CultivateTab, BodyBloodTab, ExploreTab, AlchemyGearTab, DaoLogTab
```

---

## 3. Simulation Architecture & Data Flow

### 3.1 Flat `GameState`
All simulation state lives in one plain JSON-serializable `GameState` struct:
* `version: number` (current schema version, starting at `1`)
* `rngState: number` (32-bit unsigned integer for `XorShift32`)
* `tickCount: number`, `lastSavedAtMs: number`
* `cultivator`:
  * `ageYears: number`, `lifespanYears: number`
  * `realmIndex: number`, `subStage: number` (0..3 or 1..9 depending on realm)
  * `qi: number`, `qiCap: number`
  * `comprehension: number`, `comprehensionCap: number`
  * `instability: number` (0..100; Qi Deviation / Corruption meter)
  * `foundationGrade: 'none' | 'flawed' | 'earth' | 'heaven' | 'perfect'`
  * `foundationWoundedTicks: number`
  * `hp: number`, `maxHp: number`
* `body`: 5-part *Undying Codex* levels (`skin`, `strength`, `tendons`, `bones`, `blood` with `rank` and `xp`)
* `bloodline`: `{ activeId: string | null, purity: number, shackleCap: number, unlockedInnateSpells: string[] }`
* `pathway`: `{ pathwayId: string | null, sequence: number, digestionPct: number, residualWill: number }`
* `astral`: `{ openGates: number, bondedSouls: AstralSoulBond[] }`
* `idle`: `{ activity: IdleActivity, targetId: string | null }`
* `inventory`: flat item/herb/core/pill counts + equipped `gongfaIds` (max 3) & `artifactId`
* `expedition`: `ExpeditionState | null` (active Secret Realm node map + current node + active `CombatState | null`)
* `clearedRealms`: `Record<string, { clears: number, gambitEnabled: boolean }>`
* `samsara`: `{ lives: number, daoInsights: number, unlockedDiscoveries: string[] }`
* `log`: bounded ring buffer (e.g., max 100 entries) of recent world/combat/breakthrough events.

### 3.2 Time, Offline Catch-up & Determinism
* **Live Loop:** UI drives `tick(state, dt)` at fixed 1-second simulation steps (accumulating frame delta).
* **Offline Catch-up:** On load, `elapsed = clamp(now - lastSavedAtMs, 0, MAX_OFFLINE_SECONDS)` (e.g. 7 days). Simulation runs `tick` in bounded chunks (10s steps, capped per frame or fast-forwarded) so offline progression is deterministic and respects aging, instability decay, and resource caps.
* **Invariants:** `validateGameState(state)` asserts no `NaN`/`Infinity`, non-negative resources, `0 <= instability <= 100`, `qi <= qiCap`, and valid table IDs.

---

## 4. Core Progression & World Systems

### 4.1 Comprehension-Gated Realms
* **Realm Ladder:**
  0. **Mortal** (Lifespan 100y)
  1. **Qi Condensation** (Levels 1–9, Lifespan 150y)
  2. **Foundation Establishment** (Early/Mid/Late/Peak, Lifespan 300y) — *Foundation Grade locked here*
  3. **Core Formation** (Early/Mid/Late/Peak, Lifespan 600y)
  4. **Nascent Soul** (Early/Mid/Late/Peak, Lifespan 1,200y)
  5. **Spirit Severing** (3 Severs, Lifespan 3,000y) — *Unlocks Cognitive Domain*
  6. **Dao Seeking** (Early/Mid/Late/Half-Step Immortal, Lifespan 6,000y)
  7. **True Immortal** (Lifespan 50,000y)
  8. **Dao / Essence Realm** (1–9 Essences, Lifespan 500,000y)
* **Gating Rule:** Attempting a breakthrough requires `qi >= qiCap` AND `comprehension >= realm.requiredComprehension`.
  * **Safe Breakthrough:** Both thresholds met → triggers Heavenly Tribulation (for major realm jumps) or direct advancement.
  * **Forced Breakthrough (High Risk):** If `qi >= qiCap` but `comprehension < required`, player may *force* a breakthrough, spiking `instability` (+25 to +50) and risking immediate **Qi Deviation** (wounded Foundation, lost Qi, +5y age penalty).

### 4.2 The 5 Discoverable World Systems
1. **Foundation Quality (*ISSTH*):** At Foundation Establishment, player chooses when to condense: early (**Flawed/Earth**), or wait to gather **Foundation Pills & Dao Insights** for **Heaven / 10-Pillar Perfect**. Higher grade permanently multiplies `qiCap` and combat power.
2. **5-Part Body Tempering (*A Will Eternal*):** Parallel physical training across *Skin* (Defense), *Strength* (Physical ATK), *Tendons* (Speed/Turn Priority), *Bones* (Max HP + Tribulation Mitigation), and *Blood* (Regen). Tempered via Beast Cores & *Temper Body* idle activity.
3. **Bloodline Synthesis (*Warlock / Nine Transformations*):** Harvest Beast Essences in Secret Realms to integrate a bloodline. Purity starts capped by **Blood Shackles** (e.g., 40%); alchemy & essence purification raise Purity % to shatter shackles, unlocking zero-cooldown **Innate Spells** and temporary **True Spirit Transformations** in combat.
4. **Pathways & Digestion (*LoTM*):** Discover rare Pathway Formulas/Potions in Ruins. Consuming one grants immediate Sequence abilities + `residualWill` (Instability). **Digest** via matching idle/expedition actions (e.g., *Seer* digests by exploring/divining nodes; *Sword* digests by winning duels) to unlock the next Sequence safely.
5. **Astral Gates & Constellations (*AGM*):** At Foundation, Core, Soul, and Immortal realms, open an **Astral Gate** to bond with an **Astral Soul** from Layers 1–9 of the Heavenly River. Higher layers grant stronger Mandate passives (Sword, Time, Space, Dream) but impose a Comprehension check on bonding.

### 4.3 Lifespan & Samsara
* Every 10 game ticks = 1 in-game day (tunable balance constant).
* If `ageYears >= lifespanYears`, the cultivator enters **Samsara**:
  * Resets Realm, Qi, Body, Inventory, and Age to Mortal.
  * Preserves **Dao Insights** (permanent Comprehension rate & starting Spirit Root bonus) and **World Discoveries** (known recipes, unlocked Pathways, cleared realm knowledge).
  * Player may also trigger Samsara voluntarily if their Foundation is severely flawed/ruined.

---

## 5. Idle Loop, Secret Realms & Combat

### 5.1 Background Idle Activities
Player selects one active focus:
* `meditate`: Generates Qi (scales with Foundation Grade & Gongfa).
* `study`: Generates Comprehension (scales with Scriptures & Intelligence/Arcana).
* `temper_body`: Spends Spirit Stones/Cores to advance one of the 5 Body Volumes.
* `alchemy`: Converts Herbs + Beast Cores into Healing, Stabilization (reduces Instability), or Foundation Pills.
* `digest`: Actively stabilizes `residualWill` from a Pathway Potion.
* `farm_realm`: Auto-runs a cleared Secret Realm using configured **Combat Gambits** (deterministic tick-based resolution).

### 5.2 Secret Realms (Node Maps)
* Entering a Secret Realm consumes a travel cost (or free for starter wilds) and generates a 3–5 layer branching node graph seeded from `rngState`.
* **Node Types:** `BeastLair` (combat), `DaoMonument` (Comprehension + Scripture fragment), `AncientRuin` (Pathway/Bloodline/Artifact discovery), `SpiritVein` (Qi/Heal), `TribulationAltar`, `RealmBoss`.
* State persists per-node so players can pause mid-expedition on desktop and resume on phone.

### 5.3 Tactical Turn-Based Combat & Tribulations
* **Turn Order:** Driven by Speed (`Tendons` + Gongfa + Astral modifiers).
* **Actions:**
  1. *Basic Strike* (0 Qi, builds 10 Focus/Qi)
  2. *Martial Art / Gongfa* (costs Qi, cooldown in turns)
  3. *Innate Bloodline Spell* (free/instant action once per cooldown, no Qi cost)
  4. *Consume Pill* (heal HP or reduce Instability mid-fight)
  5. *Manifest Domain / True Spirit* (ultimate burst unlocked at Spirit Severing / high Bloodline)
* **Heavenly Tribulations:** Multi-wave lightning/heart-demon encounters at major realm breakthroughs. Body Tempering (`Skin` + `Bones`) mitigates physical lightning; `Comprehension` mitigates Heart Demon/Cognitive attacks.
* **Defeat Setback:** Sets `hp = 1`, exits expedition, applies `foundationWoundedTicks` (-30% Qi regen until healed/rested), and costs `5` years of Lifespan.

---

## 6. UI Layout (Desktop & Mobile PWA)

* **Theme:** *Ink-Wash & Eldritch Parchment* — `#0e1116` obsidian background, `#161b22` ink panels, `#e6dfd3` parchment text, `#4fa889` jade accents, `#d4a853` gold breakthroughs, `#c94a4a` crimson deviation warnings.
* **Persistent Header Strip:** Realm + Sub-stage, Qi bar, Comprehension bar, Instability/Deviation indicator, Age / Lifespan.
* **5 Primary Tabs** (Bottom nav on mobile `<768px`, Left sidebar + 2-column workspace on desktop `>=768px`):
  1. **Cultivate:** Idle focus selector, Breakthrough & Tribulation panel, Gongfa slots (3), Astral Gates.
  2. **Body & Blood:** 5-Part Undying Codex progress + Bloodline Purity/Shackles + Pathway Sequence/Digestion.
  3. **Explore:** Secret Realm selector, active branching Node Map, and Turn-Based Combat Arena.
  4. **Alchemy & Gear:** Pill concoction, Natal Artifact refinement, Inventory.
  5. **Dao & Log:** Comprehension tree, World Discoveries, Samsara panel, Save Export/Import, Event Log.

---

## 7. Phased Rollout (Vertical Slices)

To keep implementation focused and playable early:
* **Phase 1 (Playable Core Spine):** `src/sim/` core loop (`tick`, `dispatch`, `XorShift32`, invariants), Realms 0–3 (Mortal → Core Formation), Comprehension gating + Instability, 5-part Body Tempering, 1st Secret Realm node map + turn-based combat, IndexedDB save/load, and full mobile/desktop PWA shell.
* **Phase 2 (Deep World Systems):** Bloodline Synthesis & Innate Spells, Pathways & Digestion (*LoTM*), Astral Gates & Constellations (*AGM*), Heavenly Tribulations, Gambit auto-farming, Samsara reincarnation.
* **Phase 3 (Higher Realms & Cloud Sync):** Realms 4–8 (Nascent Soul → Dao/Essence), Cognitive Domains, and lightweight account/cloud save sync across devices.
