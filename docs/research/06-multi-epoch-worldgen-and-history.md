# Research Track 6: Novel-Scale Multi-Epoch Worldgen & Procedural History (50,000–100,000+ Years)

> **Status:** Research Brief  
> **Target Repo:** `/home/ercnard/projects/github.com/ercorn/cultivation-idle-rpg`  
> **Current Baselines Audited:** `src/sim/v3/macroAtlas.ts` (467 LOC), `src/sim/v3/historySim.ts` (262 LOC), `src/sim/v3/worldBridge.ts` (105 LOC), `src/sim/v3/landmarks.ts` (175 LOC)

---

## 1. Executive Summary & Why 240 Years Feels Too Small for Cultivation Novels

In *xianxia*, *xuanhuan*, and eastern fantasy cultivation fiction, time is the primary dramatic currency. Realms live for millennia; sects rise from single-founder cave abodes into continental hegemons and collapse into moss-choked forbidden zones across **ten-thousand-year** cycles. A protagonist rarely stumbles upon a ruin that fell 40 years ago—they unearth a **sealed inheritance grotto from the Primordial Immortal Era 60,000 years past**, carrying a broken treasure whose true name the modern world has misremembered through three dynasties of biased chronicles.

### Audit of the Current Baseline

| Layer | Current Implementation | Gap vs. Novel-Scale Worldgen |
| :--- | :--- | :--- |
| **Hydrology (`macroAtlas.ts`)** | 42 random-start downhill walks (`step < 96`) that **terminate on local minima** (`bestX === cx && bestY === cy`). | Pits break river continuity; no basin lakes, no true watersheds, no cumulative river discharge. |
| **Climate (`macroAtlas.ts`)** | Single west-to-east moisture sweep across `y` rows (`windMoisture = 175`). | No latitude-dependent prevailing wind bands (trades vs. westerlies), no true orographic uplift/rain-shadow coupling to ridges. |
| **Site Legends (`macroAtlas.ts`)** | 11 static `SITE_BLUEPRINTS` and 3 hardcoded legend strings (`Age I..III`). | Geography and history are decoupled; sites do not *emerge* from fallen eras. |
| **History Span (`historySim.ts`)** | `years = 240` (hard-capped at `1000`), 24 ticks of 10 years. | Roughly 2–3 mortal lifetimes—far too short for extinct lineages, geological scars, buried secret realms, or hibernating Old Monsters. |
| **Historical Figures (`historySim.ts`)** | 6 figures anchored to the 7 living faction sites, born `simYears - [20..80]`. | Zero ancient elders, zero mythic founders, zero dead saints whose grudges and relics echo into the present. |
| **Chronicle & Scars (`historySim.ts`)** | Flat `SiteScar = 'intact' \| 'besieged' \| 'ruined'`, capped at 24 entries. | Cannot express *layered* ruins (e.g., an Immemorial sword-scar crater beneath an Ancient academy beneath a Modern besieged sect) or unreliable retellings. |

### Architectural Recommendation

Adopt a **Hybrid Two-Phase Worldgen Pipeline** that remains **100% seed-derived (never serialized)**, **deterministic across JS runtimes**, and completes in **`< 100 ms` total on a single browser CPU thread**:

1. **Upgraded Macro Physical Simulation (`macroAtlas.ts`, ~18–28 ms):** Keep the `256×256` typed-array grid (`65,536` cells), upgrade rivers with **Priority-Flood depression filling** (Barnes et al. 2014) + **D8 flow accumulation / lake extraction**, and add **latitude-banded prevailing winds** with orographic rain shadows inspired by Amit Patel's `mapgen2`/`mapgen4`.
2. **Hybrid Mythic Epoch Generator + Fast Forward Sim (`historySim.ts`, ~10–18 ms):** Replace the flat 240-year loop with a **4-Epoch Timeline spanning 60,000–100,000 years**:
   - **Epochs 0–2 (Immemorial, Ancient, Shattering)** use **top-down *ex post facto* mythic generation** (*Caves of Qud* style): generate high-impact civilizational beats, cataclysms, sealed vaults, mythic relics, and *biased* historical retellings directly, then stamp their physical `EpochScar` and `AncientRuin` footprints onto the atlas.
   - **Epoch 3 (Modern, ~1,000–2,000 years)** runs a **fast deterministic forward simulation** (*Dwarf Fortress* style) at variable coarse timesteps (50-year → 10-year ticks) so living factions, trade routes, lineages, active grudges, and hibernating ancient elders emerge organically on top of the buried strata.

> **High-Leverage Insight:** Run **Epoch 0–2 scar placement between Tectonics and Hydrology**. A Primordial `starfall_crater` then naturally fills with a spirit lake via Priority-Flood, and a `sword_canyon` naturally captures a river gorge—making the terrain feel genuinely shaped by ancient cultivation battles at zero extra CPU cost.

---

## 2. Literature & GDC Synthesis

### 2.1 Physical Geography & Hydrology — Red Blob Games (`mapgen2` / `mapgen4`)
- **Amit Patel — *Polygonal Map Generation for Games* (`mapgen2`):** https://www.redblobgames.com/maps/mapgen2/
- **Amit Patel — `mapgen4` (Interactive Terrain & Weather Simulation):** https://www.redblobgames.com/maps/mapgen4/ · https://github.com/redblobgames/mapgen4

Key takeaways:
- Keep our fast `256×256` typed arrays (`Int8Array`/`Uint8Array`) with O(1) `worldToMacroCell()` projection, adopting Patel's **physical rules** directly on the grid.
- Combine distance-from-coast masks with multi-octave noise and explicit ridge noise (`1 - |noise|`) along convergent Voronoi plate boundaries.
- Split prevailing winds by latitude band (equatorial easterlies, mid-latitude westerlies, polar easterlies); high terrain forces windward precipitation and leeward rain shadows.
- Route rainfall strictly downhill along a depression-filled surface and accumulate upstream discharge into streams → rivers → great rivers.

### 2.2 Priority-Flood Depression Filling — Richard Barnes (2014)
- **Barnes, R., Lehman, C., & Mulla, D. (2014).** *"Priority-flood: An optimal depression-filling and watershed-labeling algorithm for digital elevation models."* *Computers & Geosciences*, 62, 117–127. https://arxiv.org/abs/1511.04463 · https://richard.science/pubs/2014-barnes-priority-flood/ · https://github.com/r-barnes/richdem

For integer elevations (`Int8Array`, `-100..100` = **201 discrete buckets**), a bucket-queue Priority-Flood runs in **strict $O(n)$ linear time** with zero heap allocations (~2–4 ms on `256×256`). Cells where `filledElev - rawElev >= LAKE_THRESHOLD` naturally become mountain spirit lakes and inland seas with guaranteed outflow rivers.

### 2.3 Top-Down Mythic History — *Caves of Qud* (Freehold Games)
- **Grinblat, J. & Bucklew, C. B. (2017).** *"Subverting Historical Cause & Effect: Generation of Mythic Biographies in Caves of Qud."* *FDG '17*. https://www.pcgworkshop.com/
- **Grinblat, J. (GDC 2018):** *"Procedurally Generating History in Caves of Qud."*
- **Bucklew, B. & Grinblat, J. (GDC 2019):** *"End-to-End Procedural Generation in Caves of Qud."*

Key takeaways:
- Generate **dramatic, mythic beats first** and knit causal logic backward (*ex post facto* rationalization).
- Give every relic, ruin, and fallen Immortal both a **`truthSummary`** and culture-filtered **`biasedRumors` / `retellings`** so contradictory legends drive exploration and social deduction.
- Every historical record must feed concrete runtime consumers (`landmarks.ts`, `npcs.ts`, secret realms, storylets).

### 2.4 Forward Systemic History — *Dwarf Fortress* Legends & Worldgen
- **Tarn Adams — *Dwarf Fortress* Worldgen / Legends:** https://www.bay12games.com/dwarves/

Key takeaways:
- Run a lightweight multi-agent tick loop for Epoch 3 (modern era): sites rise/fall/get reclaimed, artifacts change hands, and factions accumulate grudges.
- Give relics a full **chain of custody (`provenance`)**.
- Bridge mythic eras into modern play with **hibernating ancient elders** who remember Epoch 1–2 truth and react to modern heirs holding stolen relics.

### 2.5 Determinism & PRNG Discipline (`procedural-gen` Skill)
- Derive per-system child PRNG streams (`seed_plates`, `seed_climate`, `seed_epoch_0..3`, `seed_modern_sim`, `seed_relics`).
- Validate 200+ seeds headlessly in CI checking ocean/land/river/lake invariants, bounds, and byte-identical reproducibility.

---

## 3. Concrete 4-Epoch Timeline Architecture (60,000–100,000 Years)

`totalYears` is deterministically rolled in **`[60_000, 100_000]`** from `worldSeed`:

| Epoch | Span (Years Ago) | Duration | Generation Method | Primary Outputs |
| :--- | :--- | :--- | :--- | :--- |
| **0 — Immemorial** | `totalYears` → `~35,000` | `25k–65k yr` | Top-down *ex post facto* myth | 2–4 Primordial Titans, 2–3 colossal `EpochScar`s (sword canyons, starfall craters, qi-dead zones), 1–2 deepest forbidden zones |
| **1 — Ancient** | `~35,000` → `~10,000` | `~25k yr` | Top-down empires + mythic biographies | 4–6 buried `AncientRuin` vaults, 8–12 `MythicRelic`s with provenance & biased rumors, 2–3 hibernating Ancient Elders |
| **2 — Shattering** | `~10,000` → `~1,200` | `~8.8k yr` | Top-down catastrophe DAG | Rift tears, corrupted ruins, fragmented relics, survival covenants |
| **3 — Modern** | `~1,200` → `0` (Turn 1) | `1,000–1,500 yr` | Fast deterministic **forward sim** (50-yr → 10-yr ticks) | 7+ `LivingFaction`s, active trade routes, site scars, active wars/grudges, living NPC figures & lineages |

### TypeScript Data Structures

```ts
export type EpochId = 'immemorial' | 'ancient' | 'shattering' | 'modern';

export type EpochScarKind =
  | 'sword_canyon'
  | 'starfall_crater'
  | 'qi_dead_zone'
  | 'miasma_rift'
  | 'petrified_forest'
  | 'submerged_basin';

export type RelicStatus = 'sealed' | 'lost' | 'held' | 'fragmented';

export type RetellingBias =
  | 'orthodox'
  | 'demonic'
  | 'scholarly'
  | 'folk_myth'
  | 'true_record';

export interface EpochDef {
  readonly id: EpochId;
  readonly index: 0 | 1 | 2 | 3;
  readonly name: string;
  readonly startYearsAgo: number;
  readonly endYearsAgo: number;
  readonly mode: 'ex_post_facto_myth' | 'forward_sim';
  readonly dominantTheme:
    | 'primordial_chaos'
    | 'golden_sects'
    | 'heavenly_calamity'
    | 'fragmented_revival';
  readonly summary: string;
}

export interface EpochScar {
  readonly id: string;
  readonly epochId: EpochId;
  readonly kind: EpochScarKind;
  readonly name: string;
  readonly mx: number;
  readonly my: number;
  readonly radius: number;
  readonly angleRad: number;
  readonly severity: number;
  readonly yearsAgo: number;
  readonly causedById?: string;
  readonly chronicleEntryId: string;
}

export interface AncientRuin {
  readonly id: string;
  readonly name: string;
  readonly originEpochId: Exclude<EpochId, 'modern'>;
  readonly archetype:
    | 'immortal_grotto'
    | 'sunken_academy'
    | 'sealed_treasury'
    | 'sword_tomb'
    | 'demon_prison'
    | 'broken_observatory';
  readonly mx: number;
  readonly my: number;
  readonly depthFloors: number;
  readonly sealTier: number;
  readonly collapsedYearsAgo: number;
  readonly intactness: number;
  readonly guardianElderId?: string;
  readonly relicIds: readonly string[];
  readonly layeredSiteId?: string;
  readonly scarId?: string;
}

export interface MythicRelic {
  readonly id: string;
  readonly name: string;
  readonly epithets: readonly string[];
  readonly kind: 'blade' | 'cauldron' | 'jade_slip' | 'seal' | 'lantern' | 'mirror' | 'bone';
  readonly originEpochId: EpochId;
  readonly forgedYearsAgo: number;
  readonly tier: number;
  readonly status: RelicStatus;
  readonly creatorFigureId: string;
  readonly currentRuinId?: string;
  readonly currentFactionId?: string;
  readonly currentHolderFigureId?: string;
  readonly elementTags: readonly string[];
  readonly provenance: readonly {
    readonly yearsAgo: number;
    readonly event: 'forged' | 'wielded' | 'stolen' | 'lost' | 'sealed' | 'recovered' | 'shattered';
    readonly actorId: string;
    readonly summary: string;
  }[];
  readonly truthSummary: string;
  readonly biasedRumors: Readonly<Partial<Record<RetellingBias, string>>>;
}

export interface LivingFaction {
  readonly id: string;
  readonly name: string;
  readonly homeSiteId: string;
  readonly foundedYearsAgo: number;
  readonly ancestorEpochId: EpochId;
  readonly power: number;
  readonly status: 'thriving' | 'declining' | 'fallen' | 'hidden';
  readonly bias: RetellingBias;
  readonly relations: Readonly<Record<string, number>>;
  readonly activeGrudgeIds: readonly string[];
  readonly heldRelicIds: readonly string[];
  readonly claimedRuinIds: readonly string[];
  readonly hibernatingElderIds: readonly string[];
}

export interface HistoricalRetelling {
  readonly bias: RetellingBias;
  readonly text: string;
}

export interface ChronicleEntry {
  readonly id: string;
  readonly epochId: EpochId;
  readonly yearsAgo: number;
  readonly kind:
    | 'founding'
    | 'breakthrough'
    | 'cataclysm'
    | 'betrayal'
    | 'alliance'
    | 'war'
    | 'fall'
    | 'relic_forged'
    | 'relic_lost'
    | 'elder_sealed'
    | 'elder_awakening'
    | 'ascension';
  readonly importance: 1 | 2 | 3 | 4 | 5;
  readonly siteId?: string;
  readonly ruinId?: string;
  readonly scarId?: string;
  readonly relicId?: string;
  readonly actorIds: readonly string[];
  readonly truthSummary: string;
  readonly retellings: readonly HistoricalRetelling[];
}
```

---

## 4. Performance Budget (`< 100 ms` Single-Thread)

| Phase | Algorithm / Data Structure | Est. Time (V8) | Memory |
| :--- | :--- | ---: | ---: |
| 1. Tectonic Plates & Elevation | 18 Voronoi plates + convergent ridges + 3-octave noise | `~10–14 ms` | `64 KB` |
| 2. Priority-Flood Depression Filling | 201-bucket $O(n)$ queue over `Int8Array [-100..100]` | `~2–4 ms` | `128 KB` |
| 3. Wind Moisture & Rain Shadows | 3-band latitude wind sweeps + adiabatic uplift/shadow | `~2–3 ms` | `64 KB` |
| 4. D8 Flow Direction & Discharge | Counting sort descending + rainfall propagation | `~2–4 ms` | `192 KB` |
| 5. Biomes & Metaphysical Fields | Single-pass lookup + 4 noise fields | `~5–8 ms` | `320 KB` |
| 6. Epoch 0–2 Mythic Gen + Scars | ~40–60 beats + 6–10 scar stamps | `~1–2 ms` | `< 64 KB` |
| 7. Epoch 3 Modern Forward Sim | 1,200 yrs across ~60 coarse ticks, 8–12 factions | `~1–2 ms` | `< 64 KB` |
| 8. Site/Ruin Placement & Retellings | Suitability scoring + rumor templates | `~2–4 ms` | `< 64 KB` |
| **Total Upfront Worldgen** | **Full 60k–100k-year world + hydrology** | **`~25–41 ms`** | **`~0.9–1.1 MB`** |

---

## 5. Projection Contract: History → `32×32` Chunks, Rumors, Realms & Storylets

- **Terrain Projection (`landmarks.ts`):** Discharge-scaled river widths (`1–5` tiles), `EpochScar` stamps (sword-canyon trenches, starfall crater altars, qi-dead miasma zones), `AncientRuin` entrances tied to `sealTier`, and layered sites placing hidden sub-vault stairs inside Modern faction sanctums.
- **NPC Rumors (`npcs.ts`):** Faction-affiliated NPCs pull `ChronicleEntry.retellings` filtered by `faction.bias` so different sects tell contradictory stories until the player uncovers `truthSummary`.
- **Procedural Secret Realms:** Keyed by `hash(worldSeed, ruin.id)`, `1–7` floors flavored by `originEpochId` + `EpochScarKind`, culminating in hibernating Ancient Elders and provenance-tracked `MythicRelic` fragments.
- **Dynamic Storylets (`arcs.ts`):** Awakening crises when declining factions lose power, relic resonance breakthroughs near creator scars, and contradictory stele investigations.

---

## 6. Recommended Incremental Rollout
1. Upgrade `macroAtlas.ts` with 201-bucket Priority-Flood, 3-band winds, and D8 flow accumulation.
2. Add `epochGen.ts` / extend `historySim.ts` with `EpochDef`, `EpochScar`, `AncientRuin`, `MythicRelic`, `ChronicleEntry` using `yearsAgo` and child PRNG streams.
3. Place Epoch 0–2 scars between Tectonics and Hydrology so rivers and lakes naturally adapt to ancient wounds.
4. Extend Epoch 3 forward sim to `1,200` years with relic custody, biases, and hibernating elders.
5. Project scars, ruins, and biased rumors into `landmarks.ts`, `worldBridge.ts`, `npcs.ts`, and storylets.
