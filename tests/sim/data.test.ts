import { describe, it, expect } from 'vitest';
import { createInitialState } from '../../src/sim/state';
import {
  REALMS,
  FOUNDATION_MULTIPLIERS,
  getRealmDef,
  getEffectiveQiCap,
  getCultivatorStats,
} from '../../src/sim/data/realms';
import { BODY_VOLUMES } from '../../src/sim/data/body';
import { GONGFA_TABLE } from '../../src/sim/data/gongfa';
import { ITEMS_TABLE, ALCHEMY_RECIPES } from '../../src/sim/data/items';
import { ENEMIES_TABLE, SECRET_REALMS } from '../../src/sim/data/secretRealms';

describe('Phase 1 static data tables', () => {
  it('defines Realms 0..3 with monotonic caps and lifespan', () => {
    expect(REALMS.length).toBe(4);
    for (let i = 1; i < REALMS.length; i++) {
      const prev = REALMS[i - 1]!;
      const curr = REALMS[i]!;
      expect(curr.baseQiCap).toBeGreaterThan(prev.baseQiCap);
      expect(curr.requiredComprehension).toBeGreaterThan(prev.requiredComprehension);
      expect(curr.lifespanYears).toBeGreaterThan(prev.lifespanYears);
    }
    expect(FOUNDATION_MULTIPLIERS.flawed).toBe(1.0);
    expect(FOUNDATION_MULTIPLIERS.earth).toBe(1.25);
    expect(FOUNDATION_MULTIPLIERS.heaven).toBe(1.6);
    expect(FOUNDATION_MULTIPLIERS.perfect).toBe(2.2);
    expect(getRealmDef(0).name).toBe('Mortal');
  });

  it('defines all 5 Undying Codex body volumes and 4 Gongfa scriptures', () => {
    expect(Object.keys(BODY_VOLUMES).sort()).toEqual([
      'blood',
      'bones',
      'skin',
      'strength',
      'tendons',
    ]);
    expect(Object.keys(GONGFA_TABLE).length).toBe(4);
  });

  it('ensures all alchemy recipes reference valid items', () => {
    expect(ALCHEMY_RECIPES.length).toBeGreaterThanOrEqual(3);
    for (const recipe of ALCHEMY_RECIPES) {
      expect(ITEMS_TABLE[recipe.outputItemId]).toBeDefined();
      for (const ing of recipe.ingredients) {
        expect(ITEMS_TABLE[ing.itemId]).toBeDefined();
      }
    }
  });

  it('ensures secret realms reference valid enemies and bosses', () => {
    expect(SECRET_REALMS.whispering_mist_valley).toBeDefined();
    expect(SECRET_REALMS.crimson_gorge).toBeDefined();
    for (const realm of Object.values(SECRET_REALMS)) {
      expect(ENEMIES_TABLE[realm.bossId]).toBeDefined();
      for (const enemyId of realm.enemyPool) {
        expect(ENEMIES_TABLE[enemyId]).toBeDefined();
      }
    }
  });

  it('computes effective qiCap and cultivator stats from state', () => {
    const state = createInitialState(12345);
    expect(getEffectiveQiCap(state)).toBe(100);
    const stats = getCultivatorStats(state);
    expect(stats.maxHp).toBeGreaterThan(0);
    expect(stats.atk).toBeGreaterThan(0);
    expect(stats.speed).toBeGreaterThan(0);
  });
});
