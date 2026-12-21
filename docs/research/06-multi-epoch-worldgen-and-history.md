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

### Architectural Recommendation: Quality-First Worldgen & Pre-Generation

There is **no hard `100 ms` ceiling** on worldgen quality—we only stop spending compute once quality returns diminish. Adopt a **Quality-First Hybrid Two-Phase Worldgen Pipeline** supporting both **instant-load curated pre-generated worlds** and **async custom seeds**:

1. **Pre-Generated Curated World Bundles *(Recommended Primary Mode)*:** Run an offline build-time generator (seconds per seed is completely fine) to bake **1–3 ultra-high-fidelity curated worlds** with real **hydraulic & thermal erosion** (50k–200k droplet erosion passes carving authentic river valleys, alluvial deltas, ridges, and cliffs) and deeper multi-millennial **agent-based Dwarf Fortress-style history** (full lineage trees, hundreds of chronicle events, artifact custody wars, layered ruins). Ship the compact binary/JSON world bundle so the browser loads instantaneously (`< 50 ms`).
2. **Optional Custom Seed Generation (Web Worker):** Players who want a brand-new random world generate one asynchronously in a Web Worker (1–5+ seconds, zero UI freeze) paired with a live Dwarf Fortress-style *"Simulating the Immemorial Era..."* chronicle progress view.
3. **4-Epoch Timeline (60,000–100,000 Years):**
   - **Epochs 0–2 (Immemorial, Ancient, Shattering)** use **top-down *ex post facto* mythic generation** (*Caves of Qud* style): generate high-impact civilizational beats, cataclysms, sealed vaults, mythic relics, and *biased* historical retellings directly, then stamp their physical `EpochScar` and `AncientRuin` footprints onto the atlas.
   - **Epoch 3 (Modern, ~1,000–2,000 years)** runs a **fast deterministic forward simulation** (*Dwarf Fortress* style) at variable coarse timesteps (50-year → 10-year ticks) so living factions, trade routes, lineages, active grudges, and hibernating ancient elders emerge organically on top of the buried strata.

> **High-Leverage Insight:** Run **Epoch 0–2 scar placement between Tectonics and Erosion/Hydrology**. A Primordial `starfall_crater` then naturally fills with a spirit lake via Priority-Flood, and a `sword_canyon` naturally captures an eroded river gorge—making the terrain feel genuinely shaped by ancient cultivation battles.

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

## 4. Quality Tiers & Compute Budget (No Artificial 100 ms Cap)

Instead of throttling world fidelity to fit `< 100 ms` on the main thread, pick the tier that maximizes visual and historical richness:

| Tier | Mode | Erosion & Hydrology | History Depth | Execution | Browser Load |
|---|---|---|---|---|---|
| **Fast Preview / Unit Tests** | Seed-derived on the fly | Tectonics + Priority-Flood + 3-band wind + D8 flow | 4 Epochs, ~60 mythic beats, 1,200y forward sim | Main thread (`~25–41 ms`, `~1 MB`) | Instant |
| **Custom Seed (Player Choice)** | Async Web Worker | + Hydraulic droplet erosion (50k–100k droplets) + thermal talus smoothing | 4 Epochs, hundreds of events, lineages & relic wars | Web Worker (`~1–5 s` with live *"Simulating the Immemorial Era..."* progress view) | Zero UI freeze |
| **Curated Pre-Generated Worlds *(Recommended Primary)*** | Build-time baked bundle (`1–3` hand-vetted seeds) | + High-fidelity hydraulic/thermal erosion (100k–200k droplets) carving deltas, canyons, terraces & ridges | Full multi-millennial agent-based legends (lineage trees, hundreds of chronicle entries, relic custody wars, layered ruins) | Offline build script (`tools/world-bake/`, seconds per seed) | **`< 50 ms` instant fetch/parse** |

### Why Curated Pre-Generated Bundles Are Often Superior
- **Zero diminishing-return compromise:** Spend seconds offline refining geology, river basins, and faction history, then inspect/curate the resulting maps so every starting valley and continent looks genuinely handcrafted and novel-worthy.
- **Deterministic & moddable:** Custom seeds remain fully supported in a Web Worker using the exact same generator codebase, while new players immediately drop into an extraordinarily rich, tested super-continent.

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
