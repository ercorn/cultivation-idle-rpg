import { describe, expect, it } from 'vitest';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { stepTurn } from '../../../src/sim/v2/turn';
import { chunkKey, generateChunk } from '../../../src/sim/world/chunk';

describe('v3 Slice 4 Task 1: plane-aware gameplay & chunk Qi scaling', () => {
  it('scales qiDensity on upper planes while keeping planeId=0 byte-identical', () => {
    const mortalA = generateChunk(0x517cc1b7, 0, 0);
    const mortalB = generateChunk(0x517cc1b7, 0, 0, 0);
    expect(mortalA.qiDensity).toEqual(mortalB.qiDensity);

    const spirit = generateChunk(0x517cc1b7, 0, 0, 1);
    const dao = generateChunk(0x517cc1b7, 0, 0, 4);
    expect(spirit.qiDensity[0]!).toBeGreaterThan(mortalA.qiDensity[0]!);
    expect(dao.qiDensity[0]!).toBeGreaterThan(spirit.qiDensity[0]!);
    expect(dao.qiDensity[0]!).toBeLessThanOrEqual(255);
  });

  it('MOVE on plane 1 updates plane 1 chunk & visibility without mutating Mortal chunk', () => {
    const base = createInitialWorldState(777);
    const shifted = stepTurn(base, { type: 'SHIFT_PLANE', planeId: 1 });
    const mortalBefore = shifted.chunks.get(chunkKey(0, 0, 0))!;
    const mortalVisBefore = new Uint8Array(mortalBefore.visibility);

    const moved = stepTurn(shifted, { type: 'MOVE', dx: 1, dy: 0 });
    expect(moved.currentPlane).toBe(1);
    expect(moved.entities.slots[0]!.wx).toBe(1);
    expect(moved.dirtyChunkKeys).toContain(chunkKey(0, 0, 1));
    // Caller's plane 1 chunk untouched (COW)
    expect(shifted.chunks.get(chunkKey(0, 0, 1))).not.toBe(moved.chunks.get(chunkKey(0, 0, 1)));
    // Mortal chunk visibility untouched
    expect(moved.chunks.get(chunkKey(0, 0, 0))!.visibility).toEqual(mortalVisBefore);
    validateWorldState(moved);
  });
});
