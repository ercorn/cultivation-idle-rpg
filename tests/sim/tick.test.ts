import { describe, it, expect } from 'vitest';
import { createInitialState, type GameState } from '../../src/sim/state';
import { validateGameState } from '../../src/sim/invariants';
import {
  DAYS_PER_YEAR,
  SECONDS_PER_DAY,
  TICKS_PER_DAY,
  tick,
  catchUpOffline,
} from '../../src/sim/tick';

describe('Idle tick engine & offline catch-up', () => {
  it('exports exact time constants', () => {
    expect(DAYS_PER_YEAR).toBe(365);
    expect(SECONDS_PER_DAY).toBe(10);
    expect(TICKS_PER_DAY).toBe(10);
  });

  it('meditates Qi up to qiCap and applies 30% wound penalty when wounded', () => {
    const healthy = createInitialState(1);
    const afterHealthy = tick(healthy, 10);
    expect(afterHealthy.cultivator.qi).toBeGreaterThan(0);
    expect(afterHealthy.cultivator.qi).toBeLessThanOrEqual(afterHealthy.cultivator.qiCap);

    const wounded = {
      ...createInitialState(1),
      cultivator: { ...createInitialState(1).cultivator, foundationWoundedTicks: 50 },
    };
    const afterWounded = tick(wounded, 10);
    expect(afterWounded.cultivator.qi).toBeCloseTo(afterHealthy.cultivator.qi * 0.7, 5);
    expect(afterWounded.cultivator.foundationWoundedTicks).toBe(40);
  });

  it('studies comprehension up to comprehensionCap and decays instability', () => {
    const base = createInitialState(1);
    const state = {
      ...base,
      cultivator: { ...base.cultivator, instability: 20 },
      idle: { ...base.idle, activity: 'study' as const },
    };
    const next = tick(state, 10);
    expect(next.cultivator.comprehension).toBeGreaterThan(0);
    expect(next.cultivator.comprehension).toBeLessThanOrEqual(next.cultivator.comprehensionCap);
    expect(next.cultivator.instability).toBeLessThan(20);
  });

  it('tempers body volume and consumes materials on rank up, pausing if out of materials', () => {
    const base = createInitialState(1);
    const state = {
      ...base,
      idle: { ...base.idle, activity: 'temper_body' as const, targetId: 'skin' },
    };
    const ranked = tick(state, 20);
    expect(ranked.body.skin.rank).toBeGreaterThanOrEqual(1);
    expect(ranked.inventory.spiritStones).toBeLessThan(base.inventory.spiritStones);

    const broke = {
      ...base,
      inventory: { ...base.inventory, spiritStones: 0, items: {} },
      idle: { ...base.idle, activity: 'temper_body' as const, targetId: 'skin' },
    };
    const paused = tick(broke, 30);
    expect(paused.body.skin.rank).toBe(0);
    expect(paused.idle.activity).toBe('meditate');
  });

  it('concocts alchemy pills when ingredients suffice', () => {
    const base = createInitialState(1);
    const state = {
      ...base,
      idle: { ...base.idle, activity: 'alchemy' as const, targetId: 'brew_healing_pill' },
    };
    const after = tick(state, 10);
    expect(after.inventory.items.healing_pill).toBe(2);
    expect(after.inventory.items.spirit_herb).toBe(2);
    expect(after.inventory.spiritStones).toBe(15);
  });

  it('Review Focus: 1000 * 1s ticks match 1000s offline catch-up deterministically', () => {
    let seq = createInitialState(777);
    for (let i = 0; i < 1000; i++) {
      seq = tick(seq, 1);
    }

    const batch = catchUpOffline(createInitialState(777), 1000);
    expect(batch.simulatedSeconds).toBe(1000);
    expect(batch.hitLifespan).toBe(false);
    expect(batch.state.cultivator.qi).toBeCloseTo(seq.cultivator.qi, 10);
    expect(batch.state.cultivator.comprehension).toBeCloseTo(seq.cultivator.comprehension, 10);
    expect(batch.state.cultivator.ageYears).toBeCloseTo(seq.cultivator.ageYears, 10);
    expect(batch.state.rngState).toBe(seq.rngState);
  });

  it('Review Focus: halts cleanly at lifespanYears during long offline catch-up', () => {
    const base = createInitialState(1);
    const nearEnd = {
      ...base,
      cultivator: { ...base.cultivator, ageYears: 99.9, lifespanYears: 100 },
    };
    const res = catchUpOffline(nearEnd, 86400);
    expect(res.hitLifespan).toBe(true);
    expect(res.state.cultivator.ageYears).toBe(100);
    expect(() => validateGameState(res.state)).not.toThrow();
  });

  it('Review Focus: treats zero or negative dtSeconds as a safe no-op', () => {
    const s = createInitialState(1);
    expect(tick(s, 0)).toBe(s);
    expect(tick(s, -5)).toBe(s);
  });

  it('matches 1s sequential ticks, 1000s single tick, and catchUpOffline across wound recovery and material exhaustion', () => {
    const base = createInitialState(555);
    const wounded = {
      ...base,
      cultivator: { ...base.cultivator, foundationWoundedTicks: 105 },
    };

    let seqWounded = wounded;
    for (let i = 0; i < 1000; i++) {
      seqWounded = tick(seqWounded, 1);
    }
    const singleWounded = tick(wounded, 1000);
    const offlineWounded = catchUpOffline(wounded, 1000).state;

    expect(singleWounded.cultivator.qi).toBeCloseTo(seqWounded.cultivator.qi, 10);
    expect(offlineWounded.cultivator.qi).toBeCloseTo(seqWounded.cultivator.qi, 10);
    expect(offlineWounded.cultivator.foundationWoundedTicks).toBe(0);

    // Exhaust alchemy ingredients mid-window (1 pill = 10s, then 40s left to meditate)
    const alch = {
      ...base,
      idle: { activity: 'alchemy' as const, targetId: 'brew_healing_pill', progressSeconds: 0 },
    };
    let seqAlch: GameState = alch;
    for (let i = 0; i < 50; i++) {
      seqAlch = tick(seqAlch, 1);
    }
    const singleAlch = tick(alch, 50);
    const offlineAlch = catchUpOffline(alch, 50).state;

    expect(singleAlch.inventory.items.healing_pill).toBe(seqAlch.inventory.items.healing_pill);
    expect(singleAlch.idle.activity).toBe('meditate');
    expect(singleAlch.cultivator.qi).toBeCloseTo(seqAlch.cultivator.qi, 10);
    expect(offlineAlch.cultivator.qi).toBeCloseTo(seqAlch.cultivator.qi, 10);
  });
});
