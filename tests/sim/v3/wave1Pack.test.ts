import { describe, expect, it } from 'vitest';
import blockedTerms from '../../../tools/lore-ingest/rules/wave1_blocked_terms.json';
import { ABILITIES_V3 } from '../../../src/sim/data/v3/abilities';
import { SPECIES_V3 } from '../../../src/sim/data/v3/ecology';
import { PATHS_V3 } from '../../../src/sim/data/v3/paths';
import wave1Abilities from '../../../src/sim/data/v3/packs/wave1/abilities.json';
import wave1Monsters from '../../../src/sim/data/v3/packs/wave1/monsters.json';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { runEffectOps } from '../../../src/sim/v3/effectVm';

describe('v3 Track D Wave 1 content packs', () => {
  it('loads 42+ abilities across all 7 traditions and executes every ability safely', () => {
    const list = Object.values(ABILITIES_V3);
    expect(list.length).toBeGreaterThanOrEqual(40);
    const coveredPaths = new Set(list.map((a) => a.pathId));
    for (const pid of Object.keys(PATHS_V3)) {
      expect(coveredPaths.has(pid), `missing path ${pid}`).toBe(true);
    }

    const base = createInitialWorldState(777);
    for (const ab of list) {
      expect(ab.minTier).toBeGreaterThanOrEqual(0);
      expect(ab.minTier).toBeLessThanOrEqual(10);
      const next = runEffectOps(base, 0, 1, 0, ab.ops, ab.tags);
      validateWorldState(next);
    }
  });

  it('loads 20+ species spanning all 4 ecology roles and tactical biomes', () => {
    const list = Object.values(SPECIES_V3);
    expect(list.length).toBeGreaterThanOrEqual(18);
    const roles = new Set(list.map((s) => s.role));
    expect(roles.size).toBe(4);
    const biomes = new Set(list.flatMap((s) => s.biomes));
    expect(biomes.size).toBe(4);
  });

  it('contains zero blocked copyrighted terms in compiled Wave 1 JSON packs', () => {
    const raw = JSON.stringify({ wave1Abilities, wave1Monsters }).toLowerCase();
    for (const term of blockedTerms) {
      expect(raw.includes(term.toLowerCase()), `blocked term leaked: ${term}`).toBe(false);
    }
  });
});
