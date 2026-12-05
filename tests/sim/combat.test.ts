import { describe, it, expect } from 'vitest';
import { createInitialState } from '../../src/sim/state';
import { validateGameState } from '../../src/sim/invariants';
import { dispatch } from '../../src/sim/dispatch';
import { generateExpedition, stepExpeditionNode } from '../../src/sim/expedition';
import { resolveCombatTurn } from '../../src/sim/combat';

describe('Secret Realm expeditions and turn-based combat', () => {
  it('generates a deterministic 4-layer DAG ending in a RealmBoss node', () => {
    const a = generateExpedition('whispering_mist_valley', 42);
    const b = generateExpedition('whispering_mist_valley', 42);
    expect(a).toEqual(b);

    const layers = new Set(a.expedition.nodes.map((n) => n.layer));
    expect([...layers].sort()).toEqual([0, 1, 2, 3]);
    const bossNodes = a.expedition.nodes.filter((n) => n.layer === 3);
    expect(bossNodes.length).toBe(1);
    expect(bossNodes[0]?.type).toBe('RealmBoss');
    expect(bossNodes[0]?.nextIds).toEqual([]);
  });

  it('grants Comprehension or Qi/Healing on DaoMonument and SpiritVein nodes', () => {
    let state = createInitialState(10);
    const { expedition, nextRng } = generateExpedition('whispering_mist_valley', state.rngState);
    // Guarantee deterministic test nodes in layer 0
    const customNodes = expedition.nodes.map((n, idx) =>
      idx === 0
        ? { ...n, type: 'DaoMonument' as const, enemyId: null }
        : idx === 1
          ? { ...n, type: 'SpiritVein' as const, enemyId: null }
          : n,
    );
    state = {
      ...state,
      rngState: nextRng,
      cultivator: { ...state.cultivator, hp: 50 },
      expedition: { ...expedition, nodes: customNodes },
    };

    const afterMonument = stepExpeditionNode(state, customNodes[0]!.id);
    expect(afterMonument.cultivator.comprehension).toBeGreaterThan(0);
    expect(afterMonument.expedition?.nodes[0]?.visited).toBe(true);

    // Step SpiritVein from fresh start
    const afterVein = stepExpeditionNode(state, customNodes[1]!.id);
    expect(afterVein.cultivator.qi).toBeGreaterThan(0);
    expect(afterVein.cultivator.hp).toBeGreaterThan(50);
  });

  it('runs turn-based combat via dispatch, handles Gongfa cooldowns, and increments clearedRealms on boss victory', () => {
    let state = createInitialState(99);
    state = {
      ...state,
      cultivator: {
        ...state.cultivator,
        realmIndex: 2,
        subStage: 3,
        qi: 300,
        qiCap: 1500,
        hp: 600,
        maxHp: 600,
        comprehensionCap: 320,
        lifespanYears: 300,
      },
    };
    state = dispatch(state, { type: 'START_EXPEDITION', realmId: 'whispering_mist_valley' });
    expect(state.expedition).not.toBeNull();

    const bossNode = state.expedition!.nodes.find((n) => n.type === 'RealmBoss')!;
    // Point current node directly to layer 2 parent of boss to reach boss cleanly
    const parentNode = state.expedition!.nodes.find((n) => n.nextIds.includes(bossNode.id))!;
    state = {
      ...state,
      expedition: {
        ...state.expedition!,
        currentNodeId: parentNode.id,
      },
    };

    state = dispatch(state, { type: 'ADVANCE_NODE', nodeId: bossNode.id });
    expect(state.expedition?.combat?.enemy.isBoss).toBe(true);

    // Fire Gongfa skill turn 1
    state = dispatch(state, {
      type: 'COMBAT_ACTION',
      move: { kind: 'gongfa', gongfaId: 'longevity_qi_art' },
    });
    if (state.expedition?.combat) {
      expect(state.expedition.combat.cooldowns.longevity_qi_art).toBeGreaterThan(0);
    }

    // Finish boss with basic strikes
    let guard = 0;
    while (state.expedition?.combat && guard < 30) {
      state = dispatch(state, { type: 'COMBAT_ACTION', move: { kind: 'basic' } });
      guard++;
    }

    expect(state.expedition?.combat).toBeNull();
    expect(state.expedition?.completed).toBe(true);
    expect(state.clearedRealms.whispering_mist_valley?.clears).toBe(1);
    expect(() => validateGameState(state)).not.toThrow();
  });

  it('Review Focus: combat defeat clears expedition, sets hp=1, wounds foundation, and adds 5 years age', () => {
    let state = createInitialState(7);
    state = dispatch(state, { type: 'START_EXPEDITION', realmId: 'crimson_gorge' });
    // Put player at 1 HP against Crimson Gorge boss
    const bossNode = state.expedition!.nodes.find((n) => n.type === 'RealmBoss')!;
    const parentNode = state.expedition!.nodes.find((n) => n.nextIds.includes(bossNode.id))!;
    state = {
      ...state,
      cultivator: { ...state.cultivator, hp: 1 },
      expedition: { ...state.expedition!, currentNodeId: parentNode.id },
    };
    state = stepExpeditionNode(state, bossNode.id);
    const startAge = state.cultivator.ageYears;

    state = resolveCombatTurn(state, { kind: 'basic' });
    expect(state.expedition).toBeNull();
    expect(state.cultivator.hp).toBe(1);
    expect(state.cultivator.foundationWoundedTicks).toBeGreaterThan(0);
    expect(state.cultivator.ageYears).toBe(startAge + 5);
    expect(() => validateGameState(state)).not.toThrow();
  });

  it('unlocks starlight_body_mantra from Crimson Gorge once crimson_flame_lotus is known', () => {
    let state = createInitialState(88);
    state = {
      ...state,
      cultivator: {
        ...state.cultivator,
        realmIndex: 3,
        subStage: 3,
        qi: 3000,
        qiCap: 8000,
        hp: 2000,
        maxHp: 2000,
        comprehensionCap: 700,
        lifespanYears: 600,
        foundationGrade: 'heaven',
      },
      samsara: {
        ...state.samsara,
        unlockedDiscoveries: ['crimson_flame_lotus'],
      },
    };
    state = dispatch(state, { type: 'START_EXPEDITION', realmId: 'crimson_gorge' });
    const bossNode = state.expedition!.nodes.find((n) => n.type === 'RealmBoss')!;
    const parentNode = state.expedition!.nodes.find((n) => n.nextIds.includes(bossNode.id))!;
    state = { ...state, expedition: { ...state.expedition!, currentNodeId: parentNode.id } };
    state = dispatch(state, { type: 'ADVANCE_NODE', nodeId: bossNode.id });

    let guard = 0;
    while (state.expedition?.combat && guard < 40) {
      state = dispatch(state, { type: 'COMBAT_ACTION', move: { kind: 'basic' } });
      guard++;
    }
    expect(state.samsara.unlockedDiscoveries).toContain('starlight_body_mantra');
  });
});
