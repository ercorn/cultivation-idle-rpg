import { describe, expect, it } from 'vitest';
import {
  getNotableNpcAtTile,
  getNotableNpcBoardCoord,
  seedInitialNotableNpcs,
} from '../../../src/sim/v3/npcs';

describe('v3 Slice 5 Task 3: Notable NPC board presence', () => {
  it('places upfront-seeded Notable NPCs at deterministic visible coords around camp', () => {
    const npcs = seedInitialNotableNpcs(42);
    const coords = npcs.map((n, i) => getNotableNpcBoardCoord(n, i));
    expect(coords.length).toBe(3);

    const unique = new Set(coords.map((c) => `${c.wx},${c.wy}`));
    expect(unique.size).toBe(3);

    for (let i = 0; i < npcs.length; i++) {
      const c = coords[i]!;
      expect(getNotableNpcAtTile(npcs, c.wx, c.wy)?.id).toBe(npcs[i]!.id);
    }
    expect(getNotableNpcAtTile(npcs, 99, 99)).toBeNull();
  });
});
