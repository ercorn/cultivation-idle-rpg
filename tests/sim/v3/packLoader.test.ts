import { describe, expect, it } from 'vitest';
import { ABILITIES_V3 } from '../../../src/sim/data/v3/abilities';
import { validateContentPack } from '../../../src/sim/v3/packLoader';

describe('v3 runtime content pack loader', () => {
  it('validates compiled ability packs, clamps minTier, and never mutates base registry', () => {
    const baseCount = Object.keys(ABILITIES_V3).length;
    const rawPack = [
      {
        id: 'jade_palm_pulse',
        name: 'Jade Palm Pulse',
        pathId: 'orthodox_qi',
        minTier: 12.5,
        tags: ['qi'],
        slot: 'action',
        targeting: { shape: 'single', range: 2, requiresLoS: true },
        costs: { qi: 5, stamina: 4 },
        ops: [{ op: 'DAMAGE', amount: 10, element: 'qi' }],
      },
      { id: '', name: 'Broken', ops: [] },
      { id: 'bad_ops', name: 'Bad Ops', pathId: 'orthodox_qi', minTier: 1, ops: [null] },
      null,
    ];

    const res = validateContentPack(rawPack, ABILITIES_V3);
    expect(Object.keys(ABILITIES_V3).length).toBe(baseCount);
    expect(res.rejectedCount).toBe(3);
    expect(res.abilities.jade_palm_pulse).toBeDefined();
    expect(res.abilities.jade_palm_pulse!.minTier).toBe(10.0);
  });
});
