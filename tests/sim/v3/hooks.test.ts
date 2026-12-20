import { describe, expect, it } from 'vitest';
import { SurfaceId } from '../../../src/sim/data/v2/surfaces';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import {
  applyActingDigestion,
  applyFoundationBreakthrough,
  attemptAstralGateBond,
  etchFormationArray,
  evaluateFoundationGrade,
  observeCognitiveWorld,
  synthesizeBloodline,
} from '../../../src/sim/v3/hooks';
import { worldToChunk } from '../../../src/sim/world/chunk';

describe('v3 six bespoke mechanic hooks', () => {
  it('1. FoundationGrading evaluates and clamps grades cleanly', () => {
    expect(evaluateFoundationGrade(-10)).toBe('Flawed');
    expect(evaluateFoundationGrade(15)).toBe('Flawed');
    expect(evaluateFoundationGrade(40)).toBe('Common');
    expect(evaluateFoundationGrade(65)).toBe('Earth');
    expect(evaluateFoundationGrade(85)).toBe('Heaven');
    expect(evaluateFoundationGrade(99)).toBe('Perfect');
    expect(evaluateFoundationGrade(150)).toBe('Perfect');

    const base = createInitialWorldState(11);
    const upgraded = applyFoundationBreakthrough(base, 40);
    expect(upgraded.state.cultivator.foundationQuality).toBeGreaterThanOrEqual(base.cultivator.foundationQuality);
    expect(upgraded.state.cultivator.foundationQuality).toBeLessThanOrEqual(100);
    expect(upgraded.grade).toBe(evaluateFoundationGrade(upgraded.state.cultivator.foundationQuality));
    expect(upgraded.state.cultivator.foundationGrade).toBe(upgraded.grade);
    validateWorldState(upgraded.state);
  });

  it('2. ActingDigestion advances digestionProgress and eases instability', () => {
    const base = createInitialWorldState(22);
    const stressed = {
      ...base,
      cultivator: { ...base.cultivator, instability: 40, digestionProgress: 20 },
    };
    const next = applyActingDigestion(stressed, 35);
    expect(next.cultivator.digestionProgress).toBe(55);
    expect(next.cultivator.instability).toBeLessThan(40);
    expect(next.cultivator.instability).toBeGreaterThanOrEqual(0);

    const capped = applyActingDigestion(next, 999);
    expect(capped.cultivator.digestionProgress).toBe(100);
    validateWorldState(capped);
  });

  it('3. BloodlineSynthesis handles merging and halves rejection when purified', () => {
    const base = createInitialWorldState(33);
    const first = synthesizeBloodline(base, 'crimson_wyrm', 40, false);
    expect(first.cultivator.bloodlineId).toBe('crimson_wyrm');
    expect(first.cultivator.bloodlinePurity).toBe(40);

    const clashRaw = synthesizeBloodline(first, 'frost_phoenix', 50, false);
    const clashPure = synthesizeBloodline(first, 'frost_phoenix', 50, true);
    expect(clashPure.cultivator.instability).toBeLessThanOrEqual(clashRaw.cultivator.instability);
    expect(clashRaw.cultivator.bloodlinePurity).toBeLessThanOrEqual(100);
    expect(clashRaw.cultivator.bloodlinePurity).toBeGreaterThanOrEqual(0);
    validateWorldState(clashRaw);
    validateWorldState(clashPure);
  });

  it('4. CognitiveWorld advances comprehension and handles Paradigm Shock', () => {
    const base = createInitialWorldState(44);
    const calm = observeCognitiveWorld(base, 12, 0.0);
    expect(calm.paradigmShock).toBe(false);
    expect(calm.state.cultivator.comprehension).toBeGreaterThan(base.cultivator.comprehension);
    expect(calm.state.cultivator.comprehension).toBeLessThanOrEqual(calm.state.cultivator.comprehensionCap);

    const shocked = observeCognitiveWorld(base, 10, 1.0);
    expect(shocked.paradigmShock).toBe(true);
    expect(shocked.stabilityDelta).toBeLessThan(0);
    expect(shocked.state.cultivator.cognitiveStability).toBe(
      base.cultivator.cognitiveStability + shocked.stabilityDelta,
    );
    expect(shocked.state.cultivator.instability).toBeGreaterThan(base.cultivator.instability);
    validateWorldState(shocked.state);
  });

  it('5. AstralGateRisk rewards bonding and escalates backlash for early high layers', () => {
    const base = createInitialWorldState(55);
    const safeBond = attemptAstralGateBond(base, 1);
    expect(safeBond.backlashDamage).toBeGreaterThanOrEqual(0);
    validateWorldState(safeBond.state);

    const riskyBond = attemptAstralGateBond(base, 6);
    expect(riskyBond.backlashDamage).toBeGreaterThan(safeBond.backlashDamage);
    expect(riskyBond.state.entities.slots[0]!.hp).toBeGreaterThanOrEqual(0);
    if (safeBond.succeeded) {
      expect(safeBond.state.cultivator.astralLayer).toBeGreaterThanOrEqual(1);
    }
    validateWorldState(riskyBond.state);
  });

  it('6. FormationArray etches multi-tile COW pattern and marks dirty chunks', () => {
    const base = createInitialWorldState(66);
    const pos = worldToChunk(0, 0);
    const origChunk = base.chunks.get(`${pos.cx},${pos.cy}`)!;
    const origSurface = origChunk.surface[pos.idx];

    const etched = etchFormationArray(base, 0, 0, 1, SurfaceId.SpiritWater, 5);
    const nextChunk = etched.chunks.get(`${pos.cx},${pos.cy}`)!;
    expect(nextChunk).not.toBe(origChunk);
    expect(origChunk.surface[pos.idx]).toBe(origSurface);
    expect(nextChunk.surface[pos.idx]).toBe(SurfaceId.SpiritWater);
    expect(etched.dirtyChunkKeys).toContain(`${pos.cx},${pos.cy}`);
    validateWorldState(etched);
  });
});
