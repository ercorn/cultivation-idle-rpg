# Research Track 3: Scalable Narrative, Storylets & Contextual Dialogue

**Target Project:** `cultivation-idle-rpg` (`src/sim/v3/`)  
**Status:** Complete Research Brief  
**Core Principle:** *"Author the state, not the path."*

---

## 1. Executive Summary

To support **year-long content scaling**—thousands of lines of cultivation-novel dialogue, emergent sect politics, rumors, and multi-stage tribulations—without touching engine code, `cultivation-idle-rpg` should replace hard-coded switch statements (`recordNpcInteraction` in `src/sim/v3/npcs.ts`) and flat delta arcs (`EventArcDef` in `src/sim/v3/arcs.ts`) with a **three-layer data-driven narrative architecture**:

1. **Storylet Deck / QBN Layer** (Emily Short / Failbetter *Fallen London* + *Wildermyth* casting): Discrete narrative beats with typed prerequisites, salience weights, cooldowns, exclusivity tags, and role-based NPC casting.
2. **Fuzzy Pattern-Matching Dialogue Layer** (Elan Ruskin / Valve GDC 2012 Rule Databases): Decoupled response rules evaluated against a unified world-and-NPC fact snapshot, scored by criterion specificity, cascading gracefully to general fallbacks, and writing memories back to state.
3. **Layered Ambient Text & Rumor Layer** (*Caves of Qud* + Kate Compton's Tracery grammars): Deterministic, seeded context-free grammar expansion that turns raw world-history records, active arcs, and NPC memories into living village gossip and faction secrets.

All content lives purely as validated JSON/data modules with string-table localization IDs (`DLG_*`, `STL_*`, `RMR_*`), never executable scripts or inline UI prose. The simulation tick **never pauses** to wait for the player to read or click.

### Current Baseline Audit (`src/sim/v3/`)
- **`src/sim/v3/npcs.ts`**: Strong foundations (`NotableNpc` with `favor`, `grudge`, `trait`, `role`, `faction`, `goal`, `powerTier`, bounded `memories` ring buffer of `MAX_NPC_MEMORIES = 16`, and `Tier1Npc`). However, `recordNpcInteraction` hardcodes four switch cases with literal dialogue strings, and `generateTier1Dialogue` uses a single template string.
- **`src/sim/v3/arcs.ts` & `src/sim/data/v3/arcs.ts`**: Defines 8 `EventArcDef` archetypes (`MAX_ACTIVE_ARCS = 12`) with offline progression (`advanceActiveArcs`), stage timeouts, and deterministic spawning. Currently, choices only mutate three numeric fields (`comprehensionDelta`, `spiritStonesDelta`, `instabilityDelta`), lack NPC role casting, and lack quality prerequisites.
- **`src/sim/v3/worldBridge.ts`**: Provides deterministic `getOrBuildMacroAtlas(worldSeed)` and `getOrBuildWorldHistory(worldSeed)`, giving our grammar and rumor systems rich world-fact anchors at zero extra runtime cost.

---

## 2. Deep-Dive Synthesis & Industry Citations

### 2.1 Emily Short — Storylets & Quality-Based Narrative (QBN)
- **Atomic Storylets:** Every narrative beat is an independent module gated by **qualities** (stats, traits, flags, realm tier, active arcs, time-of-year).
- **Salience-Based Selection:** Candidates are scored by urgency/relevance so crises naturally outrank routine chatter.
- **Opportunity Deck / Hand Curation:** Surface a small curated hand (3–5 cards) drawn weighted by salience rather than a wall of static buttons.
- **Cooldowns & Exclusivity:** Prevent repeats and exploits via `cooldownHours`, `oncePerRun`, `oncePerWorld`, and `exclusivityGroup` tags.
- **Sources:**
  - https://emshort.blog/2019/11/29/storylets-you-want-them/
  - https://emshort.blog/2016/04/12/beyond-branching-quality-based-quality-based-and-salience-based-narrative-structures/
  - https://emshort.blog/2014/05/03/storynexus-and-quality-based-narrative/
  - https://videlais.com/2020/03/13/storylets-and-quality-based-narrative/

### 2.2 Elan Ruskin (Valve, GDC 2012) — Dynamic Dialogue Rule Databases
- **Query Facts:** Interactions construct a flat key-value `FactBag` (player, target NPC, memories, weather, biome, faction standing, active arcs).
- **Fuzzy Pattern Matching & Specificity Scoring:** Every matched criterion increases the rule's specificity score (`criteria.length * 100 + priority`), picking the most specific match with deterministic tie-breaking.
- **Fallback Hierarchy:** Cascades cleanly to less-specific rules and finally a guaranteed `isFallback: true` baseline (`criteria: []`).
- **Memory Writes:** Winning rules atomically record memories so the next conversation acknowledges prior exchanges.
- **Sources:**
  - https://www.gdcvault.com/play/1015528/AI-driven-Dynamic-Dialog-through
  - https://steamstatic.com/apps/valve/2012/GDC_2012_Ruskin_Elan_Dynamic_Dialog.pdf
  - https://www.gamedeveloper.com/design/ai-driven-dynamic-dialog-through-fuzzy-pattern-matching

### 2.3 *Wildermyth* — Modular Biographical Storylets
- **Role-Based Casting Calls:** Storylets declare abstract `cast` slots (`speaker`, `rival`, `witness`) scored against the live `NotableNpc[]` roster.
- **Persistent Hooks / Aspects:** Characters accrue persistent traits (`qi_deviation_scarred`, `sworn_blood_debt`, `sect_exile`) that unlock bespoke scenes over months.
- **Legacy Carry-Over:** Surviving bonds and oaths crystallize into `LegacyChronicle` records across reincarnations.
- **Sources:**
  - https://www.gdcvault.com/play/1027592/Getting-Players-Emotionally-Invested-in
  - https://wildermyth.com/wiki/Hook · https://wildermyth.com/wiki/Aspect

### 2.4 *Caves of Qud*, Tracery, Ink & Yarn Spinner
- **Tracery-Style JSON Expansion Grammars:** Deterministic seeded grammars guarantee literary syntax for rumors, village barks, and inscriptions.
- **Water Ritual Knowledge Economy:** Spending `favor` with elders/NPCs extracts concrete `RumorRecord`s pointing to real macro coordinates `(mx, my)`, ruins, or active arcs.
- **Tooling Decision:** Keep structured JSON schemas (`StoryletDef`, `DialogueRuleDef`, `GrammarPack`) as the primary engine format (zero `eval()`, full CI validation). Reserve Ink (`inkjs`) / Yarn Spinner only for rare long-form set-piece chapters.
- **Sources:**
  - https://github.com/galaxykate/tracery · https://tracery.io/
  - https://www.gamedeveloper.com/design/road-to-the-igf-freehold-games-i-caves-of-qud-i-
  - https://github.com/inkle/ink/releases · https://yarnspinner.dev/

---

## 3. Extensible TypeScript & JSON Schemas

```ts
// src/sim/v3/narrativeTypes.ts

export type FactValue = string | number | boolean;
export type FactBag = Readonly<Record<string, FactValue>>;
export type CompareOp = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'not_in';

export interface FactPredicate {
  readonly fact: string;
  readonly op: CompareOp;
  readonly value: FactValue | readonly FactValue[];
}

export interface NarrativeEffect {
  readonly comprehensionDelta?: number;
  readonly spiritStonesDelta?: number;
  readonly instabilityDelta?: number;
  readonly favorDelta?: { readonly roleKey: string; readonly amount: number };
  readonly grudgeDelta?: { readonly roleKey: string; readonly amount: number };
  readonly setFlag?: { readonly key: string; readonly value: FactValue };
  readonly addHook?: { readonly roleKey: string; readonly hookId: string };
  readonly spawnArcId?: string;
  readonly emitRumorTemplateId?: string;
  readonly remember?: {
    readonly roleKey: string;
    readonly tag: string;
    readonly summaryLineId: string;
  };
  readonly completeArc?: boolean;
}

export interface CastSlotDef {
  readonly roleKey: string;
  readonly allowedRoles?: readonly ('rival' | 'mentor' | 'alchemist' | 'scholar' | 'elder')[];
  readonly requiredTraits?: readonly string[];
  readonly requiredHooks?: readonly string[];
  readonly minFavor?: number;
  readonly maxFavor?: number;
  readonly minGrudge?: number;
  readonly sameFactionAs?: string;
  readonly differentFactionFrom?: string;
  readonly optional?: boolean;
  readonly scoreWeights?: {
    readonly favorMatch?: number;
    readonly grudgeMatch?: number;
    readonly powerProximity?: number;
    readonly recentMemoryBonus?: number;
  };
}

export interface StoryletChoiceDef {
  readonly id: string;
  readonly labelId: string;
  readonly prerequisites?: readonly FactPredicate[];
  readonly effects: readonly NarrativeEffect[];
  readonly outcomeLineId: string;
  readonly nextStoryletId?: string;
}

export interface StoryletDef {
  readonly id: string;
  readonly titleId: string;
  readonly category: 'personal' | 'sect' | 'tribulation' | 'rumor' | 'legacy' | 'seasonal';
  readonly exclusivityGroup?: string;
  readonly baseSalience: number;
  readonly salienceBoosts?: readonly {
    readonly when: readonly FactPredicate[];
    readonly add: number;
  }[];
  readonly oncePerRun?: boolean;
  readonly oncePerWorld?: boolean;
  readonly cooldownHours?: number;
  readonly prerequisites: readonly FactPredicate[];
  readonly cast: readonly CastSlotDef[];
  readonly bodyLineId: string;
  readonly expiresAfterHours?: number;
  readonly defaultTimeoutEffects?: readonly NarrativeEffect[];
  readonly choices: readonly StoryletChoiceDef[];
}

export interface DialogueRuleDef {
  readonly id: string;
  readonly concept: string;
  readonly criteria: readonly FactPredicate[];
  readonly priority?: number;
  readonly cooldownHours?: number;
  readonly responseLineIds: readonly string[];
  readonly effects?: readonly NarrativeEffect[];
  readonly followUpConcept?: string;
  readonly isFallback?: boolean;
}

export type RumorTruthStatus = 'verified' | 'unverified' | 'embellished' | 'false';

export interface RumorRecord {
  readonly id: string;
  readonly templateId: string;
  readonly proseSeed: number;
  readonly targetMx?: number;
  readonly targetMy?: number;
  readonly relatedArcInstanceId?: string;
  readonly relatedNpcId?: string;
  readonly originFaction: string;
  readonly truthStatus: RumorTruthStatus;
  readonly bindings: Readonly<Record<string, string | number>>;
  readonly createdTick: number;
  readonly expiresAtTick: number;
  readonly hopCount: number;
  readonly maxHops: number;
  readonly knownByPlayer: boolean;
}
```

### Specificity Scoring Formula
1. Filter rules where `rule.concept === concept`, cooldown elapsed, and all `rule.criteria` pass.
2. Score as `score = rule.criteria.length * 100 + (rule.priority ?? 0)`.
3. Tie-break deterministically with `nextUint32(rngState)`.
4. If empty, ignore cooldown on `isFallback === true` rules so a reply is guaranteed.

---

## 4. Year-Long Content Scaling & Validation Gates

- **Directory separation:**
  - `src/sim/data/narrative/storylets/*.json`
  - `src/sim/data/narrative/dialogue/*.json`
  - `src/sim/data/narrative/grammars/*.json`
  - `src/sim/data/narrative/locales/en/*.json`
- **Closed `FACT_SCHEMA`** for IDE autocomplete and type safety.
- **Automated CI validator (`scripts/validate-narrative.ts`):** JSON/Zod schema validation, dead-end detection, fallback completeness per concept, unreachable predicate checks, string-table integrity, Tracery recursion depth cap (`12`), blocked-term/IP hygiene scan, and Monte Carlo fuzzing (1,000 queries/concept).

---

## 5. Non-Blocking Live-Heartbeat UX Contract

1. **Snapshot-at-Open, Validate-at-Commit:** Opening a storylet/conversation snapshots `cast` and prose while the world keeps ticking; choices re-validate costs/timeouts on click and degrade gracefully if expired.
2. **Bounded Non-Modal Opportunity Tray:** Max 4 active storylet cards sorted by salience; no full-screen modal ambushes.
3. **Graceful Expiration:** `expiresAfterHours` resolves silently via `defaultTimeoutEffects` when AFK.
4. **Compact Saves:** Persist only IDs, cast bindings, flag sets, cooldown maps, and bounded `rumors[]` (max 32)—never rendered prose strings.

---

## 6. Recommended Implementation Sequence
1. Add `narrativeTypes.ts`, `FACT_SCHEMA`, `evaluatePredicates()`, and `scripts/validate-narrative.ts`.
2. Migrate `recordNpcInteraction` and `generateTier1Dialogue` to Ruskin `DialogueRuleDef`.
3. Add `StoryletInstance[]` deck with casting, salience, cooldowns, and non-blocking expiration.
4. Add Tracery `RumorRecord` propagation across factions and Water-Ritual coordinate secrets.
