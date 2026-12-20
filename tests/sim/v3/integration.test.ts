import { describe, expect, it } from 'vitest';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { migrateWorldState, serializeWorldState } from '../../../src/sim/v2/migrate';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { stepTurn } from '../../../src/sim/v2/turn';
import { getNormalizedPowerTier } from '../../../src/sim/v3/paths';

describe('v3 Slice 1 kernel integration', () => {
  it('migrates legacy CIRPG2 saves missing v3 fields cleanly', () => {
    const fresh = createInitialWorldState(321);
    const serialized = serializeWorldState(fresh) as unknown as Record<string, unknown>;
    const legacyCult = { ...(serialized.cultivator as Record<string, unknown>) };
    delete legacyCult.activePaths;
    delete legacyCult.pathStages;
    delete legacyCult.foundationGrade;
    delete legacyCult.cognitiveStability;
    delete legacyCult.astralLayer;
    serialized.cultivator = legacyCult;

    const hydrated = migrateWorldState(serialized);
    expect(hydrated.cultivator.activePaths).toEqual(['orthodox_qi']);
    expect(hydrated.cultivator.pathStages).toEqual({ orthodox_qi: 0 });
    expect(hydrated.cultivator.foundationGrade).toBe('Common');
    expect(hydrated.cultivator.cognitiveStability).toBe(100);
    expect(hydrated.cultivator.astralLayer).toBe(0);
    validateWorldState(hydrated);
  });

  it('runs ADVANCE_PATH -> CAST_V3_ABILITY -> SYNTHESIZE_BLOODLINE -> ETCH_FORMATION -> serialize/migrate', () => {
    let state = createInitialWorldState(456);
    // Grant some starting Qi and comprehension for testing casts & breakthroughs
    const slots = [...state.entities.slots];
    slots[0] = { ...slots[0]!, qi: 30, qiCap: 50 };
    state = {
      ...state,
      entities: { ...state.entities, slots },
      cultivator: { ...state.cultivator, comprehension: 40 },
    };

    // 1. Advance a second path (multi-pathing)
    state = stepTurn(state, { type: 'ADVANCE_PATH', pathId: 'arcane_cognitive' });
    expect(state.cultivator.activePaths).toContain('arcane_cognitive');
    expect(state.cultivator.pathStages.arcane_cognitive).toBe(1);
    expect(getNormalizedPowerTier(state.cultivator.pathStages)).toBeGreaterThanOrEqual(1.0);
    validateWorldState(state);

    // 2. Cast a v3 ability via the EffectOp VM
    const enemy = state.entities.slots[1]!;
    state = stepTurn(state, {
      type: 'CAST_V3_ABILITY',
      abilityId: 'cinder_rune_field',
      targetWx: enemy.wx,
      targetWy: enemy.wy,
    });
    validateWorldState(state);

    // 3. Synthesize bloodline (with purifier)
    state = stepTurn(state, {
      type: 'SYNTHESIZE_BLOODLINE',
      bloodlineId: 'star_serpent',
      donorPurity: 35,
      hasPurifier: true,
    });
    expect(state.cultivator.bloodlineId).toBe('star_serpent');
    expect(state.cultivator.bloodlinePurity).toBe(35);
    validateWorldState(state);

    // 4. Etch formation array
    state = stepTurn(state, {
      type: 'ETCH_FORMATION',
      centerWx: 0,
      centerWy: 0,
      radius: 1,
    });
    validateWorldState(state);

    // 5. Full serialize -> migrate round-trip
    const roundTripped = migrateWorldState(serializeWorldState(state));
    expect(roundTripped.cultivator.activePaths).toEqual(state.cultivator.activePaths);
    expect(roundTripped.cultivator.pathStages).toEqual(state.cultivator.pathStages);
    expect(roundTripped.cultivator.bloodlineId).toBe('star_serpent');
    validateWorldState(roundTripped);
  });

  it('rejects non-integer CAST_V3_ABILITY targets and consumes action economy', () => {
    let state = createInitialWorldState(789);
    const slots = [...state.entities.slots];
    slots[0] = { ...slots[0]!, qi: 30, qiCap: 50 };
    state = { ...state, entities: { ...state.entities, slots } };

    // Non-integer coordinates rejected safely
    const badCoord = stepTurn(state, {
      type: 'CAST_V3_ABILITY',
      abilityId: 'star_step_blink',
      targetWx: 0.5,
      targetWy: 0,
    });
    expect(badCoord.entities.slots[0]!.wx).toBe(0);
    expect(badCoord.chronicle.some((e) => e.message.includes('integers'))).toBe(true);
    validateWorldState(badCoord);

    // Action ability consumes hasAction and rejects a second action cast on the same turn
    const afterFirst = stepTurn(state, {
      type: 'CAST_V3_ABILITY',
      abilityId: 'cinder_rune_field',
      targetWx: 2,
      targetWy: 0,
    });
    expect(afterFirst.turnEconomy.hasAction).toBe(false);
    const afterSecond = stepTurn(afterFirst, {
      type: 'CAST_V3_ABILITY',
      abilityId: 'cinder_rune_field',
      targetWx: 2,
      targetWy: 0,
    });
    expect(afterSecond.chronicle.some((e) => e.message.includes('No Main Action'))).toBe(true);
    validateWorldState(afterSecond);
  });
});
