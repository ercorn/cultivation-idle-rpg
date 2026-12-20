# Stage 4 Core Systems Reconciliation (Citation-Backed)

**Date:** 2026-12-19  
**Source Corpus:** `.lore-local/corpus.sqlite` (`11` novels, `17,192` chapters, `1,107,693` paragraphs — strictly local & `.gitignore`d)  
**Purpose:** Map verified lore patterns from our first 5 audited novels (`issth`, `awe`, `lotm`, `wmw`, `toma`) into unified, original simulation primitives in `src/sim/data/v2/` and `WorldState`. Every claim traces to an exact `<slug>:ch<n>:p<m>` citation ID.

---

## 1. Qi Realms, Cross-Realm Gaps & Artifact Leverage (`issth`)

- **Evidence:**
  - `issth:ch1:p54` — A 7th-level Qi Condensation cultivator can still achieve flight *before* Foundation Establishment via a Sect-bestowed Wind Pennant.
  - `issth:ch48:p6` — Even a peak 9th-level Qi Condensation cultivator stands far below Foundation Establishment, yet a 2-layer gap plus superior magical items creates overwhelming speed/lethality within the same realm.
  - `issth:ch140:p46` — Mid-Foundation Establishment unlocks a sharp power burst over early-stage peers.
- **v2 Game Primitive Mapping:**
  - `REALMS_V2` (`src/sim/data/v2/realms.ts`) + `cultivator.realmIndex`.
  - **Design Rule:** Keep *tools & artifacts* able to emulate higher-realm capabilities (e.g., Wind Pennant granting temporary flight/move bonus at low realm — honoring our *"technically possible, not arbitrarily gated"* pillar).
  - **Phase 2 Hook:** Add `cultivator.foundationQuality` (Flawed → Perfect multiplier) and sub-stage layers affecting cross-realm `atk`/`def`/speed scaling.

## 2. Parallel 5-Volume Body Tempering, Trump-Card Backlash & Macro Anomalies (`awe`)

- **Evidence:**
  - `awe:ch67:p22` — *Undying Live Forever Technique* splits into two parallel 5-volume codices; Volume 1 (*Undying Skin*) progresses through Iron → Bronze → Silver → Gold stages.
  - `awe:ch67:p25` — Volume 2 (*Undying Heavenly King*) requires discovering a jade slip (and supporting pill) to unlock.
  - `awe:ch673:p1`, `awe:ch698:p0`, `awe:ch698:p6`, `awe:ch1260:p10` — *Undying Emperor's Fist* (secret magic of Volume 4 *Undying Bones*) compresses full bodily power into a trump-card strike that leaves the user completely drained with severe physical backlash, and later evolves into *Undying Sovereign's Fist*.
  - `awe:ch993:p47` — A major Body Tempering breakthrough spawns an enormous regional sky vortex trembling the land.
- **v2 Game Primitive Mapping:**
  - `camp.discoveredPractices` (`body_tempering`) unlocked via scroll/jade-slip items (`ItemV2Def.unlocksPracticeId`).
  - `AbilityDef` supports high-`staminaCost` trump cards with self-backlash (draining `stamina`/`eff%` or inflicting `StatusBit.Wounded`) and late-game evolved ability variants (`unlocksAbilityId`).
  - `weather.activeAnomaly` (`src/sim/world/weather.ts`) models distant high-realm breakthroughs as causal regional storms/vortices logged in the Chronicle.

## 3. Potion Digestion, Instability & Sequence Pathing (`lotm`)

- **Evidence:**
  - `lotm:ch59:p59` — Advancing leaves an *undigested* potion inside the cultivator that must be actively digested before safe further advancement.
  - `lotm:ch463:p2` — High-sequence progression escalates from divination tricks toward conceptual abilities (*Sequence 2 Miracle Invoker*).
  - `lotm:ch852:p18` — Sequences terminate at a coherent Pathway apex (*Sequence 0 The Fool*).
- **v2 Game Primitive Mapping:**
  - `cultivator.instability` (`0..100`) rises when consuming powerful pills/potions/inheritances prematurely.
  - `camp.practiceId = 'digest'` (`src/sim/data/v2/skills.ts`) stabilizes residual instability and converts observations into Comprehension.
  - **Phase 2 Hook:** Add Pathway/Acting triggers where performing specific in-world actions (`forage`, `observation`, `combat` styles) accelerates digestion directly without artificial wait timers.

## 4. Bloodline Ancestor Ceiling, Evolution & Suppression (`wmw`)

- **Evidence:**
  - `wmw:ch411:p5` — An inherited *Giant Kemoyin Serpent Bloodline* accelerates advancement all the way up to the ancestor species' rank (Morning Star / Rank 4).
  - `wmw:ch629:p2` — Evolving the bloodline scales up the passive advancement and combat support.
  - `wmw:ch758:p17` — Higher-purity/evolved bloodlines exert hierarchical suppression over lower descendants.
- **v2 Game Primitive Mapping:**
  - **Phase 2 Hook:** Add `bloodlineId`, `bloodlinePurity` (`0..100`), and `bloodlineCeiling` to `WorldState.cultivator`, unlocking zero-chant `swift`-slot Innate Spells (`AbilityDef.slot = 'swift'`) and passive aura suppression on matching `beast` factions.

## 5. Cognitive Comprehension & Paradigm Feedback (`toma`)

- **Evidence:**
  - `toma:ch7:p21` — Studying structured texts/libraries (*Magic (Arcana)*) unlocks theoretical breakthroughs alongside physical/spiritual practice.
  - `toma:ch7:p44` — Advancing theoretical understanding reshapes the very rules of how spellcasting works (*World Feedback*).
- **v2 Game Primitive Mapping:**
  - `cultivator.comprehension` / `comprehensionCap` (`src/sim/v2/state.ts`) gates realm progression independently of raw Qi, raised via world observation, ruins/altars, and `digest` camp practice.

---

## Next Implementation Targets (v2 Phase 2 Checklist)
- [ ] `src/sim/data/v2/items.ts` — Add artifact-emulated movement/flight tool (*Wind Pennant* pattern) and jade-slip scroll unlocking `body_tempering`.
- [ ] `src/sim/data/v2/abilities.ts` — Add high-stamina/backlash trump-card ability flag (`selfBacklashHp` / `selfStaminaDrain`) + evolution chain (`evolvesToAbilityId`).
- [ ] `src/sim/v2/state.ts` — Add optional parallel-track fields (`foundationQuality`, `bodyVolumes`, `bloodlinePurity`, `actingTags`) with strict `validateWorldState` invariants.
- [ ] `src/sim/v2/turn.ts` — Hook `observation` & `acting` XP triggers + causal `WorldAnomaly` spawns from high-realm NPC breakthroughs.
