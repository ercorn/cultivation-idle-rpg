import { describe, it, expect } from 'vitest';
import {
  TerrainId,
  SurfaceId,
  SURFACE_REACTIONS,
} from '../../../src/sim/data/v2/surfaces';
import { PROTO_SKILLS, PRACTICE_DEFS } from '../../../src/sim/data/v2/skills';
import { ABILITIES_TABLE } from '../../../src/sim/data/v2/abilities';
import { ITEMS_TABLE } from '../../../src/sim/data/v2/items';
import { BIOMES_TABLE } from '../../../src/sim/data/v2/biomes';
import { REALMS_V2 } from '../../../src/sim/data/v2/realms';

describe('v2 data-driven tables', () => {
  it('defines valid TerrainId, SurfaceId, and SURFACE_REACTIONS', () => {
    expect(TerrainId.Grass).toBe(0);
    expect(TerrainId.CampArray).toBe(8);
    expect(SurfaceId.None).toBe(0);
    expect(SurfaceId.MistFog).toBe(7);

    expect(SURFACE_REACTIONS.length).toBeGreaterThanOrEqual(4);
    for (const r of SURFACE_REACTIONS) {
      expect(r.existing).toBeGreaterThan(0);
      expect(r.incoming).toBeGreaterThan(0);
      expect(r.resultSurface).toBeGreaterThanOrEqual(0);
    }
  });

  it('defines Proto23 skills and starter vs discoverable camp practices', () => {
    expect(PROTO_SKILLS.walking).toBeDefined();
    expect(PROTO_SKILLS.famine).toBeDefined();
    expect(PRACTICE_DEFS.rest.starter).toBe(true);
    expect(PRACTICE_DEFS.forage.starter).toBe(true);
    expect(PRACTICE_DEFS.qi_breathing.starter).toBe(false);
  });

  it('defines action and swift abilities plus equipment durability', () => {
    const slots = new Set(Object.values(ABILITIES_TABLE).map((a) => a.slot));
    expect(slots.has('action')).toBe(true);
    expect(slots.has('swift')).toBe(true);

    const ironBlade = ITEMS_TABLE.iron_blade;
    expect(ironBlade).toBeDefined();
    expect(ironBlade?.maxDurability).toBeGreaterThan(0);
  });

  it('defines biomes and realms', () => {
    expect(Object.keys(BIOMES_TABLE).length).toBeGreaterThanOrEqual(4);
    expect(REALMS_V2.length).toBeGreaterThanOrEqual(4);
  });
});
