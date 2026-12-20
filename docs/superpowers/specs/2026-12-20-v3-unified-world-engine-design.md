# v3 Unified World Engine — Design Specification

**Date:** 2026-12-20  
**Status:** Draft for Review  
**Supersedes / Extends:** [2026-12-16-v2-grid-sim-design.md](./2026-12-16-v2-grid-sim-design.md)  
**Related Docs:**
- [2026-12-19-lore-ingestion-pipeline-design.md](./2026-12-19-lore-ingestion-pipeline-design.md)
- [2026-12-19-core-systems-reconciliation.md](../../notes/reconciliation/2026-12-19-core-systems-reconciliation.md)
- [worldgen-and-systems-backlog.md](../../notes/worldgen-and-systems-backlog.md)

---

## 1. Vision & Core Pillars

Build a **single, vast, original Super-Continent + shared upper planes** (*Spirit World*, *Astral River*, *Starry Sky*, *Immortal/Dao Realms*) where **all 11 reference novels' cultivation systems, abilities, monster archetypes, and story structures** coexist under one unified ruleset — powering **our own original emergent world and stories** without copying copyrighted character or continent names.

### Core Pillars
1. **Normalized Power Envelope (`0.0` Mortal → `10.0` Apex):** Every tradition keeps its own step count, resource rules, asymmetries, and drawbacks, while roughly matching combat scale at `0.0` (Mortal) and `10.0` (Apex) so players and enemies from different paths can coexist meaningfully in the same world.
2. **Free Multi-Pathing With Organic Friction & Rare Synergies:** Zero class locks — you may pursue *any* path you discover. Mixing incompatible paths imposes harsh systemic tension (*WMW*-style Bloodline Rejection, Cognitive Dissonance, Qi Deviation, Lifespan drag on 3+ active paths). Rare tag combinations unlock deep resonances.
3. **Multi-Lifetime Persistent World:** Mastering every path in a single lifetime is borderline impossible — not literally impossible. When Lifespan or catastrophe claims a cultivator, the **world persists** (Sanctuaries, Formations, stored scriptures/pills, faction shifts, scars) so future lifetimes can build across generations.
4. **Data-Driven Content Packs (Zero Hardcoded Abilities):** Rather than writing `if (abilityId === ...)` branches in `turn.ts`, hundreds of abilities, spells, hexes, items, monsters, and story archetypes compile into schema-validated data packs executed by one composable `EffectOp[]` VM + 6 targeted mechanic hooks.
5. **The 11-Book Litmus Test:** Our world doesn't copy any novel's plot verbatim, but it must have the scale, geography, ecology, institutions, and history to plausibly host any of the 11 books' storylines.

---

## 2. Normalized Power Envelope (`0.0–10.0`) & Multi-Path Matrix

Every cultivation system is a data-driven `PathDef` with stages mapped onto a continuous `0.0–10.0` tier scale:

| Tier | Band | Orthodox Qi (*ISSTH/AWE/SR*) | Body Tempering (*AWE/NTTS*) | Pathway Sequences (*LoTM*) | Magus / Bloodline (*WMW*) | Arcana / Knight (*ToMA*) | Astral / Berserker (*AGM/PoTT*) |
|---:|---|---|---|---|---|---|---|
| **0.0** | Mortal | Mortal | Mortal Flesh | Ordinary Human | Mortal / Apprentice | Civilian / Sq. | Mortal Tribesman |
| **1.0** | Awakening | Qi Condensation (1–10) | Vol 1: Iron→Gold Skin | Seq 9 → Seq 8 | Acolyte (1–3) | Apprentice / Ord. Knight | Body Ref. / Blood Solid. |
| **2.0** | Foundation | Foundation Est. (Flawed→Perfect) | Vol 2: Heavenly King | Seq 7 → Seq 6 | Rank 1 (Vapor→Crystal) | Circles 1–3 / Grand Knight | Yuanfu / Awakening |
| **3.0** | Core / Mid | Core Formation | Vol 3: Undying Tendons | Seq 5 | Rank 2–3 | Circles 4–6 / Radiant | Heavenly Dipper / Bone Sac. |
| **4.0** | Soul / Demigod | Nascent Soul | Vol 4: Undying Bones | Seq 4 (Demigod) | Rank 4 (Morning Star) | Circles 7–9 | Celestial Phenom / Berserker Soul |
| **5.0** | Domain / Saint | Spirit Severing | Vol 5: Undying Blood | Seq 3 (Saint) | Rank 5 (Radiant Moon) | Archmage / Gold Knight | Immortal Found. / Life Matrix |
| **6.0–7.5** | Dao / Angel | Dao Seeking → True Immortal | True Spirit (1–6) | Seq 2 → Seq 1 (Angel) | Rank 6–7 (Breaking Dawn) | Legendary (Tier 1–2) | Immortal King → Emperor |
| **8.0–9.0** | Sovereign | Dao Lord → Dao Sovereign | True Spirit (7–9) | King of Angels / Seq 0 | Rank 8–9 (Laws) | Legendary Apex / Demi-God | Empyrean → World Overlord |
| **10.0** | Apex | Paragon / Essence Master | Grand Ascension / Eternal | Above the Sequence | World-Origin Warlock | Cognitive Lawmaker | God King / Transcendence |

### `TAG_INTERACTION_MATRIX` (Affinity Tags)
Tags: `qi`, `flesh`, `eldritch`, `bloodline`, `arcane`, `astral`, `totem`, `formation`, `alchemy`.

- **Harsh Friction (Default when mixing):**
  - `bloodline` + second `bloodline` → **Bloodline Rejection** (HP/Stamina backlash, purity ceiling unless purified/synthesized).
  - `eldritch` + `arcane` → **Cognitive Dissonance** (rational worldviews fracture under eldritch whispers; spikes `Instability`).
  - `eldritch` + `qi` → **Qi Deviation Risk** (meridian instability on breakthroughs).
  - 3+ active paths simultaneously → multiplying **Lifespan & Comprehension drag**.
- **Rare Deep Synergies (Discoverable):**
  - `arcane` + `formation` → **Geometric Resonance** (+25% formation efficiency & comprehension gain).
  - `flesh` + `totem` → **Primal Vessel** (-35% physical trump-card backlash).
  - `astral` + `qi` → **Celestial Meridians** (ambient night / Starry Sky Qi recovery boost).
  - `alchemy` + `bloodline` → **Purification Catalyst** (halves Bloodline Rejection friction).

---

## 3. Composable `EffectOp[]` Ability VM & 6 Bespoke Mechanic Hooks

```ts
export interface AbilityV3Def {
  readonly id: string;
  readonly name: string;
  readonly pathId: string;
  readonly minTier: number;               // Soft proficiency guidance, not an artificial wall
  readonly tags: readonly AffinityTag[];
  readonly slot: 'action' | 'swift' | 'reaction' | 'passive';
  readonly targeting: {
    shape: 'self' | 'single' | 'line' | 'cone' | 'ring';
    range: number;
    requiresLoS: boolean;
  };
  readonly costs: {
    stamina?: number;
    qi?: number;
    spirituality?: number;
    hp?: number;
    itemCharges?: string;
  };
  readonly ops: readonly EffectOp[];      // Executed sequentially by runEffectOps()
  readonly evolutions?: readonly {
    targetAbilityId: string;
    condition: ConditionExpr;
  }[];
  readonly sourceRefs?: readonly string[]; // Design-doc/pack provenance IDs
}
```

### Core `EffectOp` Primitives
- `DAMAGE` (physical/qi/soul/mental, scaling attr, elevation/bloodline multipliers)
- `HEAL_OR_RESOURCE` (restore/drain HP, Stamina, Qi, Spirituality, Hunger)
- `APPLY_STATUS` / `CLEANSE_STATUS` (Burning, Wet, Shocked, Chilled, Wounded, Obscured, Madness, Suppressed, Sealed, Flying)
- `SPAWN_SURFACE` (plugs directly into our existing surface reaction matrix)
- `DISPLACE` (knockback with wall-slam bonus, pull, blink/teleport)
- `SUMMON_ENTITY` (Sword Spirits, Totem Projections, Marionettes, Constructs in `EntityTable`)
- `SEAL_OR_STEAL` (temporarily seal target ability/slot or copy a skill)
- `ALTER_TERRAIN` (shatter walls, raise earth pillars, etch Formation Array nodes)
- `AURA_SUPPRESS` (tier/bloodline/domain pressure check in radius)
- `SELF_BACKLASH` (HP/Stamina/Instability cost after trump cards)

### Six Targeted Bespoke Mechanic Hooks
1. **`FoundationGrading`** (*ISSTH/AGM*): Breakthrough preparation grades permanent ceiling (`Flawed → Common → Earth → Heaven → Perfect`).
2. **`ActingDigestion`** (*LoTM*): Potions/inheritances grant immediate power + Residual Will (`Instability`); matching in-world actions digest it organically.
3. **`BloodlineSynthesis`** (*WMW/SR/NTTS*): Active bloodlines, Ancestor Tier Ceiling, Purity %, and alchemical extraction/purification.
4. **`CognitiveWorld`** (*ToMA*): Research/Observation builds worldview models; contradictions trigger **Paradigm Shock** (risk + Comprehension payoff).
5. **`AstralGateRisk`** (*AGM*): Early high-layer *Astral River* bonding yields stronger traits at escalating backlash risk.
6. **`FormationArray`** (*ISSTH/AWE*): Multi-tile terrain rune patterns generating persistent AoE buffs, traps, or Qi-gathering fields.

---

## 4. Multi-Scale World Architecture

Clarifying the three scales cleanly:
1. **Macro World Atlas (`256×256` macro cells):** Each macro cell spans `4×4` tactical chunks (`128×128` tiles) → **`32,768 × 32,768` continuous Super-Continent** (>1 billion playable tiles), compactly stored as flat `TypedArray`s (~2 MB in RAM; only `worldSeed` + mutated deltas saved).
2. **Tactical Paged Chunks (`32×32` `WorldChunk`s):** Internal memory/persistence paging tiles (like Minecraft chunks), generated deterministically from `(worldSeed, planeId, cx, cy)` + the enclosing Macro Cell.
3. **Camera Viewport (e.g. `17×13` tiles):** The visible window into the seamless world rendered by `GridCanvas.tsx` (or a future low-fidelity 3D renderer).

### Four-Pass Semi-Realistic Worldgen (Target Architecture — see Backlog Track A)
1. **Pass 1 — Tectonics & Elevation:** Continental plates, mountain ranges, volcanic rifts, archipelagos, ocean basins.
2. **Pass 2 — Climate & Hydrology:** Latitude temperature, prevailing winds, rain shadows, downhill river erosion to coasts.
3. **Pass 3 — Metaphysical Fields:** Spirit Vein fault lines, Arcane Ley nodes, Eldritch Fog coastlines, Astral Resonance plateaus.
4. **Pass 4 — Pre-Play Historical Sim ("Legends" Pass):** Centuries of deterministic macro-history seeding Sects, Magus Academies, Arcane Congresses, Churches, Berserker Tribes, Ancient Ruins, Forbidden Zones, and Past Wars.

### Shared Upper Planes (`planeId`)
`0 = Mortal Super-Continent`, `1 = Spirit World`, `2 = Astral River`, `3 = Starry Sky`, `4 = Immortal / Dao Realms` — reusing the same chunk/entity engine with distinct ambient physics, entered via Planar Rifts, Astral Gates, or high-tier breakthroughs.

---

## 5. Living Beings Ecosystem & Tiered NPCs

To make the world feel alive with wildlife, monsters, rivals, and mentors (detailed research tracked in Backlog Track C):
- **Biome Ecology:** Passive animals (prey/forage fauna), territorial predators, Bloodline Beasts (harvestable essences/cores), and wandering faction patrols — scaled smoothly to regional macro biome & tier.
- **Tier 1 NPCs (Procedural Commons):** Merchants, villagers, outer disciples, guards — generated deterministically from faction/culture templates with concise, varied template-driven dialogue, barter/repair hooks, and local rumors linking to nearby Chronicle events.
- **Tier 2 NPCs (Notable Individuals):** Rivals, mentors, sect elders, alchemists, high-sequence/arcane figures — persistent across offline time with goals, personality traits, **Memory/Relationship graphs** (favor, grudge, witnessed events, debts), autonomous progression/breakthroughs, and richer programmatic dialogue reflecting past encounters.

---

## 6. Emergent Story-Archetype Engine & Multi-Lifetime Legacy

- **`EventArcDef` State Machines:** Data-driven story archetypes (*Sect Entrance Trial, Secret Realm Opening, Bloodline Hunt, Arcane Paradigm Debate, Eldritch Outbreak, Ruin Auction, Border War, Heavenly Tribulation Storm*) anchored to Macro Atlas queries (`locationQuery`, `factionRoles`, `preconditions`, `stages`, `choices`, `worldMutations`, `timeoutHours`).
- **World Moves On:** Arcs progress offline whether the player intervenes or not, emitting Chronicle leads and permanent world mutations (ruins, battle scars, border shifts).
- **Multi-Lifetime Legacy:** When a cultivator dies (Lifespan exhaustion, Loss of Control, failed Tribulation), the world persists. The next lifetime (new mortal / heir / disciple) can discover past Sanctuaries, inherit stored scriptures/pills, and encounter factions shaped by earlier lives.

---

## 7. `$0` Extra Spend Corpus-to-Content-Pack Compiler

- **Strict Budget Constraint — `$0` Extra Spend (No Paid APIs, No Local Ollama):**
  - Do **not** use a paid external Gemini Batch API key or run local Ollama (GTX 1080 Ti hardware limit).
  - Instead, rely on our deterministic `tools/lore-ingest/` pipeline to compress 33.7M words into compact, citation-backed ~1–2k-token **Evidence Dossiers** (`export-only`), then process them selectively using **existing Antigravity IDE quota** in high-ROI batches (top post-AC `score` + Wiki Audit coverage first).
  - Slice 3 will also research **zero-cost / free-tier extraction options** (e.g., free-tier model endpoints or further deterministic rule-based extraction) to expand coverage without touching work/IDE quota.
- **Originalization & Compile Step (`compile_pack.py`):**
  - Reads verified `.lore-local/cards/` + reconciliation rules, strips/replaces copyrighted character/continent names, normalizes stats onto the `0.0–10.0` power envelope, and emits validated **Content Packs** (`src/sim/data/v3/packs/{paths,abilities,items,monsters,arcs}.json`).
  - Adding 50 new abilities or a new monster roster requires **zero changes to `turn.ts` or `GridCanvas.tsx`**.

---

## 8. Phased 3-Slice Rollout

1. **Slice 1 — Composable Kernel:** `PathDef` (`0.0–10.0`), `TAG_INTERACTION_MATRIX`, `EffectOp[]` Ability VM, and the 6 targeted mechanic hooks replacing hardcoded `if` branches in `turn.ts`.
2. **Slice 2 — Macro Atlas, Upper Planes, Ecology & Multi-Lifetime Legacy:** `256×256` 4-pass worldgen + World Map zoom view + `planeId` support + biome wildlife/monsters + persistent legacy loop (validated against the 11-Book Litmus Test).
3. **Slice 3 — Story-Archetype Engine, Tiered NPCs & Content Pack Compiler:** `EventArcDef` engine, Tier 1/Tier 2 NPC memory & dialogue systems, and `$0` surgical `export-only` dossiers (plus researched free-tier options) → `compile_pack.py` content packs covering all 11 books' mechanics and enemy archetypes.
