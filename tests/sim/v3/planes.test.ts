import { describe, expect, it } from 'vitest';
import { MACRO_SIZE } from '../../../src/sim/v3/macroAtlas';
import { PLANE_DEFS, worldToMacroCell, type PlaneId } from '../../../src/sim/v3/planes';
import { chunkKey, getOrCreateChunk, hashChunkSeed, type WorldChunk } from '../../../src/sim/world/chunk';

describe('v3 upper planes and backward-compatible chunk keys', () => {
  it('defines all 5 shared planes with ascending qiMult and minRecommendedTier', () => {
    const ids: PlaneId[] = [0, 1, 2, 3, 4];
    for (const id of ids) {
      const def = PLANE_DEFS[id];
      expect(def).toBeDefined();
      expect(def.id).toBe(id);
      if (id > 0) {
        expect(def.qiMult).toBeGreaterThan(PLANE_DEFS[(id - 1) as PlaneId].qiMult);
        expect(def.minRecommendedTier).toBeGreaterThan(PLANE_DEFS[(id - 1) as PlaneId].minRecommendedTier);
      }
    }
  });

  it('keeps planeId=0 chunk keys backward-compatible and separates upper planes', () => {
    expect(chunkKey(0, 0)).toBe('0,0');
    expect(chunkKey(3, -2, 0)).toBe('3,-2');
    expect(chunkKey(3, -2, 1)).toBe('p1:3,-2');
    expect(chunkKey(0, 0, 2)).toBe('p2:0,0');
    expect(chunkKey(0, 0, 4)).toBe('p4:0,0');

    // hashChunkSeed stays byte-identical for planeId=0
    expect(hashChunkSeed(12345, 2, -1)).toBe(hashChunkSeed(12345, 2, -1, 0));
    expect(hashChunkSeed(12345, 2, -1, 1)).not.toBe(hashChunkSeed(12345, 2, -1, 0));

    // getOrCreateChunk keeps Mortal and Upper Plane chunks separate in the same Map
    const chunks = new Map<string, WorldChunk>();
    const mortal = getOrCreateChunk(chunks, 777, 0, 0, 0);
    const spirit = getOrCreateChunk(chunks, 777, 0, 0, 1);
    expect(chunks.size).toBe(2);
    expect(chunks.get('0,0')).toBe(mortal);
    expect(chunks.get('p1:0,0')).toBe(spirit);
  });

  it('maps world tile coordinates into clamped [0, MACRO_SIZE-1] macro cells', () => {
    const origin = worldToMacroCell(0, 0);
    expect(origin.mx).toBe(MACRO_SIZE / 2);
    expect(origin.my).toBe(MACRO_SIZE / 2);

    const neg = worldToMacroCell(-999999, -999999);
    expect(neg.mx).toBe(0);
    expect(neg.my).toBe(0);

    const pos = worldToMacroCell(999999, 999999);
    expect(pos.mx).toBe(MACRO_SIZE - 1);
    expect(pos.my).toBe(MACRO_SIZE - 1);
  });
});
