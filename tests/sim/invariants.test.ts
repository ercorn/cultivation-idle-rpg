import { describe, it, expect } from 'vitest';
import { nextUint32, nextFloat01 } from '../../src/sim/rng';
import {
  CURRENT_STATE_VERSION,
  MAX_LOG_ENTRIES,
  createInitialState,
} from '../../src/sim/state';
import { validateGameState } from '../../src/sim/invariants';
import { appendLog } from '../../src/sim/log';

describe('XorShift32 RNG', () => {
  it('produces identical deterministic sequences for identical seeds and normalizes seed 0', () => {
    const [s1, v1] = nextUint32(12345);
    const [s2, v2] = nextUint32(12345);
    expect(s1).toBe(s2);
    expect(v1).toBe(v2);

    const [zeroNext, zeroVal] = nextUint32(0);
    expect(zeroNext).not.toBe(0);
    expect(zeroVal).toBeGreaterThan(0);

    const [, f] = nextFloat01(12345);
    expect(f).toBeGreaterThanOrEqual(0);
    expect(f).toBeLessThan(1);
  });
});

describe('GameState and invariants', () => {
  it('creates a valid initial state at version 1', () => {
    const state = createInitialState(12345);
    expect(state.version).toBe(CURRENT_STATE_VERSION);
    expect(CURRENT_STATE_VERSION).toBe(1);
    expect(() => validateGameState(state)).not.toThrow();
  });

  it('rejects invalid cultivator bounds and NaN values', () => {
    const base = createInitialState(12345);

    expect(() =>
      validateGameState({ ...base, cultivator: { ...base.cultivator, qi: -1 } }),
    ).toThrow();
    expect(() =>
      validateGameState({ ...base, cultivator: { ...base.cultivator, qi: Number.NaN } }),
    ).toThrow();
    expect(() =>
      validateGameState({
        ...base,
        cultivator: { ...base.cultivator, qi: base.cultivator.qiCap + 1 },
      }),
    ).toThrow();
    expect(() =>
      validateGameState({ ...base, cultivator: { ...base.cultivator, instability: 101 } }),
    ).toThrow();
    expect(() =>
      validateGameState({ ...base, cultivator: { ...base.cultivator, realmIndex: -1 } }),
    ).toThrow();
  });

  it('caps log entries at MAX_LOG_ENTRIES with FIFO eviction', () => {
    let state = createInitialState(12345);
    for (let i = 0; i < MAX_LOG_ENTRIES + 15; i++) {
      state = appendLog({ ...state, tickCount: i }, { kind: 'info', message: `entry-${i}` });
    }
    expect(state.log.length).toBe(MAX_LOG_ENTRIES);
    expect(state.log[0]?.message).toBe('entry-15');
    expect(state.log[MAX_LOG_ENTRIES - 1]?.message).toBe(`entry-${MAX_LOG_ENTRIES + 14}`);
  });
});
