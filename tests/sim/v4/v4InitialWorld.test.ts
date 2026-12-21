import { describe, expect, it } from 'vitest';
import { TerrainId, isTerrainWalkable } from '../../../src/sim/data/v2/surfaces';
import { DISCOVERY_FLAGS, hasFlag } from '../../../src/sim/v2/discovery';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { createInitialWorldState, createV4InitialWorldState } from '../../../src/sim/v2/state';
import {
  applyStrike,
  computePlayerAtk,
  computePlayerDef,
  stepTurn,
} from '../../../src/sim/v2/turn';
import { getNotableNpcBoardCoord } from '../../../src/sim/v3/npcs';
import { worldToChunk } from '../../../src/sim/world/chunk';

describe('v4 initial world state, combat helpers, WAIT, OBSERVE_TILE & INTERACT_NPC proximity', () => {
  it('createV4InitialWorldState initializes a pure mortal Beat 1 world with no nearby hostiles and a guaranteed anomaly', () => {
    const state = createV4InitialWorldState(0x1234abcd, 1000);
    validateWorldState(state);

    expect(state.version).toBe(2);
    expect(state.worldMinutes).toBe(0);
    expect(state.cultivator.ageYears).toBe(16);
    expect(state.cultivator.startingAgeYears).toBe(16);
    expect(state.cultivator.birthWorldMinutes).toBe(0);
    expect(state.discoveryFlags).toEqual({
      [DISCOVERY_FLAGS.MORTAL_AWARENESS]: 0,
    });

    // Pure mortal inventory and paths
    expect(state.inventory.spiritStones).toBe(0);
    expect(state.inventory.items.wild_fruit).toBe(2);
    expect(state.inventory.items.qi_breathing_scroll ?? 0).toBe(0);
    expect(state.inventory.items.wind_pennant ?? 0).toBe(0);
    expect(state.inventory.items.undying_skin_slip ?? 0).toBe(0);
    expect(state.cultivator.activePaths).toEqual([]);
    expect(
      state.cultivator.knownAbilities.every((id) => id === 'basic_strike'),
    ).toBe(true);

    // Safe clearing: zero hostiles within Chebyshev dist <= 10 of (0, 0)
    const player = state.entities.slots[0]!;
    expect(player.wx).toBe(0);
    expect(player.wy).toBe(0);
    for (let i = 1; i < state.entities.slots.length; i++) {
      const e = state.entities.slots[i];
      if (!e || e.hp <= 0) continue;
      if (e.faction === 'beast' || e.faction === 'rogue') {
        const dist = Math.max(Math.abs(e.wx - player.wx), Math.abs(e.wy - player.wy));
        expect(dist).toBeGreaterThan(10);
      }
    }

    // Guaranteed walkable anomaly tile (SpiritVein or Altar) within Chebyshev dist 3..5
    let foundAnomaly: { wx: number; wy: number; terrain: number } | null = null;
    for (let wy = -5; wy <= 5; wy++) {
      for (let wx = -5; wx <= 5; wx++) {
        const dist = Math.max(Math.abs(wx), Math.abs(wy));
        if (dist < 3 || dist > 5) continue;
        const pos = worldToChunk(wx, wy);
        const chunk = state.chunks.get(`${pos.cx},${pos.cy}`);
        if (!chunk) continue;
        const terrain = chunk.terrain[pos.idx]!;
        if (
          (terrain === TerrainId.SpiritVein || terrain === TerrainId.Altar) &&
          isTerrainWalkable(terrain)
        ) {
          foundAnomaly = { wx, wy, terrain };
          break;
        }
      }
      if (foundAnomaly) break;
    }
    expect(foundAnomaly).not.toBeNull();
  });

  it('keeps legacy createInitialWorldState unchanged', () => {
    const legacy = createInitialWorldState(0x517cc1b7);
    expect(legacy.inventory.spiritStones).toBe(10);
    expect(legacy.cultivator.activePaths).toEqual(['orthodox_qi']);
    expect(legacy.cultivator.knownAbilities).toContain('ember_spark');
  });

  it('OBSERVE_TILE scans Chebyshev dist <= 1 and unlocks FIRST_ANOMALY_SEEN + QI_SENSED near anomaly', () => {
    let state = createV4InitialWorldState(0x1234abcd);

    // Find the anomaly tile within 3..5 tiles
    let anomalyCoord: { wx: number; wy: number } | null = null;
    for (let wy = -5; wy <= 5; wy++) {
      for (let wx = -5; wx <= 5; wx++) {
        const dist = Math.max(Math.abs(wx), Math.abs(wy));
        if (dist < 3 || dist > 5) continue;
        const pos = worldToChunk(wx, wy);
        const chunk = state.chunks.get(`${pos.cx},${pos.cy}`);
        if (!chunk) continue;
        const terrain = chunk.terrain[pos.idx]!;
        if (terrain === TerrainId.SpiritVein || terrain === TerrainId.Altar) {
          anomalyCoord = { wx, wy };
          break;
        }
      }
      if (anomalyCoord) break;
    }
    expect(anomalyCoord).not.toBeNull();

    // Observing at (0, 0) (distance >= 3) should NOT unlock anomaly flags
    const farObserved = stepTurn(state, { type: 'OBSERVE_TILE' });
    expect(hasFlag(farObserved, DISCOVERY_FLAGS.FIRST_ANOMALY_SEEN)).toBe(false);
    expect(hasFlag(farObserved, DISCOVERY_FLAGS.QI_SENSED)).toBe(false);

    // Place player adjacent (Chebyshev dist === 1) to anomaly
    const slots = [...state.entities.slots];
    slots[0] = { ...slots[0]!, wx: anomalyCoord!.wx - 1, wy: anomalyCoord!.wy };
    state = { ...state, entities: { ...state.entities, slots } };

    const nearObserved = stepTurn(state, { type: 'OBSERVE_TILE' });
    expect(hasFlag(nearObserved, DISCOVERY_FLAGS.FIRST_ANOMALY_SEEN)).toBe(true);
    expect(hasFlag(nearObserved, DISCOVERY_FLAGS.QI_SENSED)).toBe(true);
  });

  it('INTERACT_NPC rejects when dist > 1 and succeeds when dist <= 1', () => {
    let state = createV4InitialWorldState(0x998877);
    const npc = state.notableNpcs[0]!;
    const npcCoord = getNotableNpcBoardCoord(npc, 0);

    // Player starts at (0, 0); offset[0] is (2, 1) -> Chebyshev dist = 2 > 1
    const tooFar = stepTurn(state, {
      type: 'INTERACT_NPC',
      npcId: npc.id,
      interactionKind: 'greet',
    });
    expect(tooFar.notableNpcs[0]!.favor).toBe(npc.favor);
    expect(tooFar.notableNpcs[0]!.grudge).toBe(npc.grudge);
    expect(tooFar.notableNpcs[0]!.memories.length).toBe(0);
    expect(
      tooFar.chronicle[tooFar.chronicle.length - 1]!.message.toLowerCase(),
    ).toContain('too far');

    // Move player adjacent (dist === 1)
    const slots = [...state.entities.slots];
    slots[0] = { ...slots[0]!, wx: npcCoord.wx - 1, wy: npcCoord.wy };
    state = { ...state, entities: { ...state.entities, slots } };

    const closeEnough = stepTurn(state, {
      type: 'INTERACT_NPC',
      npcId: npc.id,
      interactionKind: 'greet',
    });
    expect(closeEnough.notableNpcs[0]!.memories.length).toBe(1);
    expect(closeEnough.notableNpcs[0]!.favor).toBeGreaterThan(npc.favor);
  });

  it('handles WAIT exhaustively in stepTurn and recovers a small amount of stamina', () => {
    let state = createV4InitialWorldState(42);
    const slots = [...state.entities.slots];
    slots[0] = { ...slots[0]!, stamina: Math.max(0, slots[0]!.maxStamina - 20) };
    state = { ...state, entities: { ...state.entities, slots } };
    const beforeStamina = state.entities.slots[0]!.stamina;

    const afterWait = stepTurn(state, { type: 'WAIT' });
    validateWorldState(afterWait);
    expect(afterWait.entities.slots[0]!.stamina).toBeGreaterThan(beforeStamina);
    expect(afterWait.entities.slots[0]!.stamina).toBeLessThanOrEqual(
      afterWait.entities.slots[0]!.maxStamina,
    );
  });

  it('exports computePlayerAtk, computePlayerDef, and applyStrike helpers', () => {
    const state = createInitialWorldState(77);
    expect(typeof computePlayerAtk(state)).toBe('number');
    expect(computePlayerAtk(state)).toBeGreaterThan(0);
    expect(typeof computePlayerDef(state)).toBe('number');
    expect(computePlayerDef(state)).toBeGreaterThanOrEqual(0);
    expect(typeof applyStrike).toBe('function');
  });
});
