import { describe, it, expect } from 'vitest';
import { createInitialState } from '../../src/sim/state';
import { validateGameState } from '../../src/sim/invariants';
import { REALMS } from '../../src/sim/data/realms';
import { dispatch, getBreakthroughComprehensionReq } from '../../src/sim/dispatch';

describe('dispatch player actions', () => {
  it('advances subStage and realmIndex on safe breakthrough and locks foundationGrade on Realm 1->2', () => {
    let state = createInitialState(100);
    // Mortal -> Qi Condensation
    state = {
      ...state,
      cultivator: {
        ...state.cultivator,
        qi: state.cultivator.qiCap,
        comprehension: getBreakthroughComprehensionReq(state),
      },
    };
    state = dispatch(state, { type: 'ATTEMPT_BREAKTHROUGH', force: false });
    expect(state.cultivator.realmIndex).toBe(1);
    expect(state.cultivator.subStage).toBe(0);
    expect(state.cultivator.lifespanYears).toBe(REALMS[1]!.lifespanYears);

    // Peak Qi Condensation -> Foundation Establishment with Heaven grade
    state = {
      ...state,
      cultivator: {
        ...state.cultivator,
        subStage: REALMS[1]!.subStageCount - 1,
        qi: 99999,
        comprehensionCap: 500,
        comprehension: 200,
      },
      inventory: {
        ...state.inventory,
        items: { ...state.inventory.items, foundation_pill: 1 },
      },
    };
    // clamp qi to current qiCap cleanly
    state = {
      ...state,
      cultivator: { ...state.cultivator, qi: state.cultivator.qiCap },
    };
    state = dispatch(state, {
      type: 'ATTEMPT_BREAKTHROUGH',
      force: false,
      foundationGrade: 'heaven',
    });
    expect(state.cultivator.realmIndex).toBe(2);
    expect(state.cultivator.foundationGrade).toBe('heaven');
    expect(state.cultivator.lifespanYears).toBe(REALMS[2]!.lifespanYears);
    expect(state.inventory.items.foundation_pill).toBe(0);
  });

  it('blocks non-forced breakthrough when comprehension is below requirement', () => {
    const base = createInitialState(100);
    const readyQi = {
      ...base,
      cultivator: { ...base.cultivator, qi: base.cultivator.qiCap, comprehension: 5 },
    };
    const next = dispatch(readyQi, { type: 'ATTEMPT_BREAKTHROUGH', force: false });
    expect(next.cultivator.realmIndex).toBe(0);
    expect(next.log[next.log.length - 1]?.kind).toBe('warning');
  });

  it('Review Focus: forced breakthrough at high instability clamps instability to 100 and triggers Qi Deviation', () => {
    const base = createInitialState(100);
    const risky = {
      ...base,
      cultivator: {
        ...base.cultivator,
        qi: base.cultivator.qiCap,
        comprehension: 5,
        instability: 75,
      },
    };
    const next = dispatch(risky, { type: 'ATTEMPT_BREAKTHROUGH', force: true });
    expect(next.cultivator.instability).toBe(100);
    expect(next.cultivator.foundationWoundedTicks).toBeGreaterThan(0);
    expect(next.cultivator.ageYears).toBe(base.cultivator.ageYears + 5);
    expect(next.cultivator.qi).toBeLessThan(risky.cultivator.qi);
    expect(next.cultivator.realmIndex).toBe(0);
    expect(() => validateGameState(next)).not.toThrow();
  });

  it('consumes pills to heal hp and stabilize instability, no-oping at 0 count', () => {
    const base = createInitialState(100);
    const hurt = {
      ...base,
      cultivator: {
        ...base.cultivator,
        hp: 30,
        instability: 40,
        foundationWoundedTicks: 30,
      },
      inventory: {
        ...base.inventory,
        items: { ...base.inventory.items, healing_pill: 1, stabilization_pill: 0 },
      },
    };
    const healed = dispatch(hurt, { type: 'CONSUME_PILL', itemId: 'healing_pill' });
    expect(healed.cultivator.hp).toBe(100);
    expect(healed.inventory.items.healing_pill).toBe(0);
    expect(healed.cultivator.foundationWoundedTicks).toBe(10);

    const noPill = dispatch(healed, { type: 'CONSUME_PILL', itemId: 'stabilization_pill' });
    expect(noPill.cultivator.instability).toBe(40);
  });

  it('triggers Samsara, incrementing lives and granting permanent daoInsights', () => {
    const base = createInitialState(100);
    const veteran = {
      ...base,
      cultivator: {
        ...base.cultivator,
        realmIndex: 2,
        subStage: 1,
        comprehension: 80,
      },
      samsara: {
        lives: 0,
        daoInsights: 0,
        unlockedDiscoveries: ['taiji_yinyang_circulation'],
      },
    };
    const reborn = dispatch(veteran, { type: 'TRIGGER_SAMSARA' });
    expect(reborn.samsara.lives).toBe(1);
    expect(reborn.samsara.daoInsights).toBeGreaterThan(0);
    expect(reborn.samsara.unlockedDiscoveries).toContain('taiji_yinyang_circulation');
    expect(reborn.cultivator.realmIndex).toBe(0);
    expect(reborn.cultivator.ageYears).toBe(16);
    expect(() => validateGameState(reborn)).not.toThrow();
  });

  it('rejects premature heaven/perfect foundation choice without silently downgrading to earth', () => {
    const base = createInitialState(100);
    const peakQi = {
      ...base,
      cultivator: {
        ...base.cultivator,
        realmIndex: 1,
        subStage: REALMS[1]!.subStageCount - 1,
        qi: 99999,
        qiCap: 99999,
        comprehensionCap: 500,
        comprehension: 50,
      },
    };
    const rejected = dispatch(peakQi, {
      type: 'ATTEMPT_BREAKTHROUGH',
      force: false,
      foundationGrade: 'perfect',
    });
    expect(rejected.cultivator.realmIndex).toBe(1);
    expect(rejected.cultivator.foundationGrade).toBe('none');
    expect(rejected.log[rejected.log.length - 1]?.kind).toBe('warning');
  });

  it('blocks CONSUME_PILL during active combat and rejects foundation_pill consumption', () => {
    let state = createInitialState(100);
    state = {
      ...state,
      cultivator: { ...state.cultivator, hp: 40 },
      inventory: {
        ...state.inventory,
        items: { ...state.inventory.items, healing_pill: 2, foundation_pill: 1 },
      },
    };

    // foundation_pill cannot be consumed as a pill
    const afterCatalyst = dispatch(state, { type: 'CONSUME_PILL', itemId: 'foundation_pill' });
    expect(afterCatalyst.inventory.items.foundation_pill).toBe(1);

    // start combat and verify CONSUME_PILL is blocked outside Combat Arena
    state = dispatch(state, { type: 'START_EXPEDITION', realmId: 'whispering_mist_valley' });
    const beastNode = state.expedition!.nodes.find((n) => n.type === 'BeastLair')!;
    state = dispatch(state, { type: 'ADVANCE_NODE', nodeId: beastNode.id });
    expect(state.expedition?.combat).not.toBeNull();

    const blocked = dispatch(state, { type: 'CONSUME_PILL', itemId: 'healing_pill' });
    expect(blocked.cultivator.hp).toBe(40);
    expect(blocked.inventory.items.healing_pill).toBe(2);
  });

  it('normalizes stale targetId when switching activities', () => {
    let state = createInitialState(100);
    state = dispatch(state, {
      type: 'SET_ACTIVITY',
      activity: 'alchemy',
      targetId: 'brew_foundation_pill',
    });
    state = dispatch(state, {
      type: 'SET_ACTIVITY',
      activity: 'temper_body',
      targetId: 'brew_foundation_pill',
    });
    expect(state.idle.targetId).toBe('skin');
  });
});
