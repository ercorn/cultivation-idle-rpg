import { describe, expect, it } from 'vitest';
import { isTerrainWalkable } from '../../../src/sim/data/v2/surfaces';
import { SPECIES_V3 } from '../../../src/sim/data/v3/ecology';
import { MAX_ENTITIES, createEntityTable, spawnEntity } from '../../../src/sim/entities/entityTable';
import { spawnEcologyForChunk } from '../../../src/sim/v3/ecology';
import { generateChunk, worldToChunk } from '../../../src/sim/world/chunk';

describe('v3 living biome ecology', () => {
  it('defines 8+ originalized species spanning all 4 ecology roles', () => {
    const list = Object.values(SPECIES_V3);
    expect(list.length).toBeGreaterThanOrEqual(8);
    const roles = new Set(list.map((s) => s.role));
    expect(roles.has('passive_fauna')).toBe(true);
    expect(roles.has('predator')).toBe(true);
    expect(roles.has('bloodline_beast')).toBe(true);
    expect(roles.has('faction_patrol')).toBe(true);
  });

  it('spawns deterministically on walkable unoccupied tiles without mutating input EntityTable', () => {
    const table = createEntityTable();
    const origCount = table.activeCount;
    const chunk = generateChunk(0x517cc1b7, 1, 0);

    const a = spawnEcologyForChunk(table, chunk, 0x517cc1b7, 1, 0, 1.0, 3);
    const b = spawnEcologyForChunk(table, chunk, 0x517cc1b7, 1, 0, 1.0, 3);

    expect(table.activeCount).toBe(origCount);
    expect(a.activeCount).toBeGreaterThan(origCount);
    expect(a.activeCount).toBeLessThanOrEqual(origCount + 3);
    expect(a.slots).toEqual(b.slots);

    for (let i = 1; i < MAX_ENTITIES; i++) {
      const e = a.slots[i];
      if (!e) continue;
      const pos = worldToChunk(e.wx, e.wy);
      expect(pos.cx).toBe(1);
      expect(pos.cy).toBe(0);
      expect(isTerrainWalkable(chunk.terrain[pos.idx]!)).toBe(true);
    }
  });

  it('respects MAX_ENTITIES cap gracefully', () => {
    let full = createEntityTable();
    while (full.activeCount < MAX_ENTITIES) {
      const res = spawnEntity(full, {
        kind: 'filler',
        faction: 'beast',
        wx: 1,
        wy: 1,
        hp: 10,
        maxHp: 10,
        qi: 0,
        qiCap: 0,
        stamina: 10,
        maxStamina: 10,
        atk: 1,
        def: 0,
        speed: 5,
        ownerSlot: null,
      });
      if (!res) break;
      full = res.table;
    }
    const chunk = generateChunk(999, 2, 2);
    const after = spawnEcologyForChunk(full, chunk, 999, 2, 2, 2.0, 4);
    expect(after.activeCount).toBe(MAX_ENTITIES);
  });
});
