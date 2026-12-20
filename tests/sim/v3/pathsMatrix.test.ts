import { describe, expect, it } from 'vitest';
import { PATHS_V3 } from '../../../src/sim/data/v3/paths';
import { getNormalizedPowerTier, type PathDef } from '../../../src/sim/v3/paths';
import { evaluateTagInteractions } from '../../../src/sim/v3/tagMatrix';

describe('v3 PathDef traditions & normalized 0.0-10.0 power envelope', () => {
  it('defines all 7 originalized traditions ascending from 0.0 to 10.0', () => {
    const expectedIds = [
      'orthodox_qi',
      'body_tempering',
      'pathway_sequence',
      'bloodline_warlock',
      'arcane_cognitive',
      'astral_constellation',
      'totem_berserker',
    ];
    for (const id of expectedIds) {
      const path: PathDef | undefined = PATHS_V3[id];
      expect(path, `missing path ${id}`).toBeDefined();
      expect(path!.stages.length).toBeGreaterThanOrEqual(8);
      expect(path!.stages[0]!.powerTier).toBe(0.0);
      expect(path!.stages[path!.stages.length - 1]!.powerTier).toBe(10.0);
      for (let i = 1; i < path!.stages.length; i++) {
        expect(path!.stages[i]!.powerTier).toBeGreaterThan(path!.stages[i - 1]!.powerTier);
        expect(path!.stages[i]!.index).toBe(i);
        expect(path!.stages[i]!.breakthroughCost).toBeGreaterThanOrEqual(0);
        expect(Number.isFinite(path!.stages[i]!.lifespanBonusYears)).toBe(true);
      }
    }
  });

  it('computes normalized power tier bounded to [0.0, 10.0]', () => {
    expect(getNormalizedPowerTier({})).toBe(0.0);
    expect(getNormalizedPowerTier({ orthodox_qi: 0 })).toBe(0.0);
    expect(getNormalizedPowerTier({ orthodox_qi: 2 })).toBeGreaterThan(0.0);
    expect(getNormalizedPowerTier({ orthodox_qi: 999 })).toBe(10.0);
    // Secondary path grants small bounded synergy bonus without exceeding 10.0
    const single = getNormalizedPowerTier({ orthodox_qi: 4 });
    const dual = getNormalizedPowerTier({ orthodox_qi: 4, body_tempering: 4 });
    expect(dual).toBeGreaterThan(single);
    expect(dual).toBeLessThanOrEqual(10.0);
    expect(Number.isFinite(getNormalizedPowerTier({ unknown_path: 5 }))).toBe(true);
  });
});

describe('v3 TAG_INTERACTION_MATRIX friction and synergies', () => {
  it('triggers Bloodline Rejection on dual bloodlines and halves it with alchemy', () => {
    const raw = evaluateTagInteractions(['bloodline'], 2, 2);
    expect(raw.frictions.some((f) => f.id === 'bloodline_rejection')).toBe(true);
    expect(raw.bloodlineRejectionMult).toBeGreaterThan(1.0);
    expect(raw.instabilityDelta).toBeGreaterThan(0);

    const purified = evaluateTagInteractions(['bloodline', 'alchemy'], 2, 2);
    expect(purified.synergies.some((s) => s.id === 'purification_catalyst')).toBe(true);
    expect(purified.bloodlineRejectionMult).toBeLessThan(raw.bloodlineRejectionMult);
    expect(purified.bloodlineRejectionMult).toBeGreaterThanOrEqual(0.5);
  });

  it('triggers Cognitive Dissonance (eldritch + arcane) and Qi Deviation (eldritch + qi)', () => {
    const dissonance = evaluateTagInteractions(['eldritch', 'arcane'], 2, 0);
    expect(dissonance.frictions.some((f) => f.id === 'cognitive_dissonance')).toBe(true);
    expect(dissonance.instabilityDelta).toBeGreaterThan(0);

    const deviation = evaluateTagInteractions(['eldritch', 'qi'], 2, 0);
    expect(deviation.frictions.some((f) => f.id === 'qi_deviation_risk')).toBe(true);
    expect(deviation.instabilityDelta).toBeGreaterThan(0);
  });

  it('triggers multiplying lifespan & comprehension drag on 3+ active paths', () => {
    const two = evaluateTagInteractions(['qi', 'flesh'], 2, 0);
    const three = evaluateTagInteractions(['qi', 'flesh', 'astral'], 3, 0);
    const five = evaluateTagInteractions(['qi', 'flesh', 'astral', 'arcane', 'eldritch'], 5, 0);

    expect(two.lifespanDragMult).toBe(1.0);
    expect(three.lifespanDragMult).toBeGreaterThan(1.0);
    expect(three.comprehensionDragMult).toBeGreaterThan(1.0);
    expect(five.lifespanDragMult).toBeGreaterThan(three.lifespanDragMult);
    expect(Number.isFinite(five.lifespanDragMult)).toBe(true);
    expect(Number.isFinite(five.comprehensionDragMult)).toBe(true);
    expect(five.lifespanDragMult).toBeLessThanOrEqual(4.0);
    expect(five.comprehensionDragMult).toBeLessThanOrEqual(4.0);
  });

  it('activates rare synergies with explicit finite upper caps', () => {
    const res = evaluateTagInteractions(
      ['arcane', 'formation', 'flesh', 'totem', 'astral', 'qi', 'alchemy', 'bloodline'],
      4,
      1,
    );
    const synIds = res.synergies.map((s) => s.id);
    expect(synIds).toContain('geometric_resonance');
    expect(synIds).toContain('primal_vessel');
    expect(synIds).toContain('celestial_meridians');
    expect(synIds).toContain('purification_catalyst');

    expect(res.formationEfficiencyBonus).toBeCloseTo(0.25, 5);
    expect(res.backlashReduction).toBeLessThanOrEqual(0.5);
    expect(res.backlashReduction).toBeCloseTo(0.35, 5);
    expect(res.nightQiRecoveryBonus).toBeGreaterThan(0);
    expect(res.bloodlineRejectionMult).toBeGreaterThanOrEqual(0.5);
    expect(res.instabilityDelta).toBeGreaterThanOrEqual(0);
  });
});
