import { describe, expect, it } from 'vitest';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { stepWorldOffline } from '../../../src/sim/v2/offline';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { stepTurn } from '../../../src/sim/v2/turn';
import { maybeSpawnWorldArc } from '../../../src/sim/v3/arcs';

describe('v3 Slice 4 Task 3: organic online & offline world arc auto-spawning', () => {
  it('spawns arcs deterministically and respects soft cap of 3 active arcs', () => {
    let state = createInitialWorldState(321);
    let rng = state.rngState;
    for (let i = 0; i < 5; i++) {
      const res = maybeSpawnWorldArc(state, rng);
      state = res.state;
      rng = res.rngState;
    }
    expect(state.activeArcs.length).toBe(3);
    validateWorldState(state);
  });

  it('auto-spawns an arc on the 12-turn cadence and during offline windows >= 6h', () => {
    let state = createInitialWorldState(654);
    for (let t = 0; t < 12; t++) {
      state = stepTurn(state, { type: 'END_TURN' });
    }
    expect(state.worldTick).toBe(12);
    expect(state.activeArcs.length).toBeGreaterThanOrEqual(1);
    validateWorldState(state);

    const baseOff = createInitialWorldState(987);
    const off = stepWorldOffline(baseOff, 3600 * 6);
    expect(off.state.activeArcs.length).toBeGreaterThanOrEqual(1);
    expect(off.eventsLogged).toBeGreaterThanOrEqual(1);
    validateWorldState(off.state);
  });
});
