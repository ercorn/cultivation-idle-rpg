import { describe, expect, it } from 'vitest';
import { ARCS_V3 } from '../../../src/sim/data/v3/arcs';
import {
  MAX_ACTIVE_ARCS,
  advanceActiveArcs,
  resolveArcChoice,
  spawnEventArc,
} from '../../../src/sim/v3/arcs';
import { createInitialWorldState } from '../../../src/sim/v2/state';

describe('v3 emergent EventArcDef story-archetype engine', () => {
  it('defines all 8 originalized story archetypes', () => {
    const expected = [
      'sect_entrance_trial',
      'secret_realm_opening',
      'bloodline_hunt',
      'arcane_paradigm_debate',
      'eldritch_outbreak',
      'ruin_auction',
      'border_war',
      'heavenly_tribulation_storm',
    ];
    for (const id of expected) {
      expect(ARCS_V3[id], `missing arc ${id}`).toBeDefined();
      expect(ARCS_V3[id]!.stages.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('spawns arcs deterministically, avoids duplicates, and respects MAX_ACTIVE_ARCS', () => {
    let state = createInitialWorldState(101);
    state = { ...state, activeArcs: [] };

    state = spawnEventArc(state, 'sect_entrance_trial', 120, 128);
    expect(state.activeArcs.length).toBe(1);

    // Duplicate active arcDefId skipped
    const dup = spawnEventArc(state, 'sect_entrance_trial', 120, 128);
    expect(dup.activeArcs.length).toBe(1);

    // Cap enforcement
    const filler = Array.from({ length: MAX_ACTIVE_ARCS }, (_, i) => ({
      id: `arc_${i}`,
      arcDefId: `custom_${i}`,
      stageIndex: 0,
      elapsedHours: 0,
      mx: 100,
      my: 100,
    }));
    const full = { ...state, activeArcs: filler };
    const afterFull = spawnEventArc(full, 'border_war', 100, 100);
    expect(afterFull.activeArcs.length).toBe(MAX_ACTIVE_ARCS);
  });

  it('advances and expires arcs offline even without player intervention', () => {
    let state = createInitialWorldState(202);
    state = spawnEventArc(state, 'ruin_auction', 130, 130);
    expect(state.activeArcs[0]!.stageIndex).toBe(0);

    const mid = advanceActiveArcs(state, 16);
    expect(mid.activeArcs[0]!.stageIndex).toBeGreaterThanOrEqual(1);

    const done = advanceActiveArcs(mid, 200);
    expect(done.activeArcs.length).toBe(0);
    expect(done.chronicle.length).toBeGreaterThan(state.chronicle.length);
  });

  it('resolves arc choices cleanly and clamps cultivator/inventory rewards', () => {
    let state = createInitialWorldState(303);
    state = spawnEventArc(state, 'arcane_paradigm_debate', 128, 128);
    const inst = state.activeArcs[0]!;
    const choice = ARCS_V3.arcane_paradigm_debate!.stages[0]!.choices[0]!;

    const after = resolveArcChoice(state, inst.id, choice.id);
    expect(after.cultivator.comprehension).toBeLessThanOrEqual(after.cultivator.comprehensionCap);
    expect(after.cultivator.instability).toBeGreaterThanOrEqual(0);
    expect(after.cultivator.instability).toBeLessThanOrEqual(100);
    expect(after.inventory.spiritStones).toBeGreaterThanOrEqual(0);
  });
});
