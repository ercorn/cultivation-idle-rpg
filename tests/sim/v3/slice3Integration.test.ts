import { describe, expect, it } from 'vitest';
import { ARCS_V3 } from '../../../src/sim/data/v3/arcs';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { migrateWorldState, serializeWorldState } from '../../../src/sim/v2/migrate';
import { stepWorldOffline } from '../../../src/sim/v2/offline';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { stepTurn } from '../../../src/sim/v2/turn';
import { spawnEventArc } from '../../../src/sim/v3/arcs';
import { getNotableNpcBoardCoord } from '../../../src/sim/v3/npcs';

describe('v3 Slice 3 integration (arcs, NPCs, offline progression, migration)', () => {
  it('migrates legacy CIRPG2 saves missing activeArcs and notableNpcs cleanly', () => {
    const fresh = createInitialWorldState(515);
    const payload = serializeWorldState(fresh) as unknown as Record<string, unknown>;
    delete payload.activeArcs;
    delete payload.notableNpcs;

    const hydrated = migrateWorldState(payload);
    expect(hydrated.activeArcs).toEqual([]);
    expect(hydrated.notableNpcs.length).toBe(3);
    validateWorldState(hydrated);
  });

  it('progresses activeArcs and notableNpcs during stepWorldOffline', () => {
    let state = createInitialWorldState(616);
    state = spawnEventArc(state, 'sect_entrance_trial', 128, 128);
    const off = stepWorldOffline(state, 3600 * 18);
    expect(off.simulatedHours).toBe(18);
    expect(off.state.activeArcs[0]!.elapsedHours).toBeGreaterThanOrEqual(18);
    validateWorldState(off.state);
  });

  it('handles INTERACT_NPC and RESOLVE_ARC_CHOICE round-tripping through serialize/migrate', () => {
    let state = createInitialWorldState(717);
    const npc = state.notableNpcs[0]!;
    const npcId = npc.id;
    const npcCoord = getNotableNpcBoardCoord(npc, 0);
    const slots = [...state.entities.slots];
    slots[0] = { ...slots[0]!, wx: npcCoord.wx - 1, wy: npcCoord.wy };
    state = { ...state, entities: { ...state.entities, slots } };
    state = stepTurn(state, { type: 'INTERACT_NPC', npcId, interactionKind: 'gift' });
    expect(state.notableNpcs[0]!.memories.length).toBe(1);
    expect(state.notableNpcs[0]!.favor).toBeGreaterThan(0);

    state = spawnEventArc(state, 'ruin_auction', 128, 128);
    const arc = state.activeArcs[0]!;
    const choiceId = ARCS_V3.ruin_auction!.stages[0]!.choices[0]!.id;
    state = stepTurn(state, { type: 'RESOLVE_ARC_CHOICE', arcInstanceId: arc.id, choiceId });

    const rt = migrateWorldState(serializeWorldState(state));
    expect(rt.notableNpcs[0]!.memories.length).toBe(1);
    validateWorldState(rt);
  });
});
