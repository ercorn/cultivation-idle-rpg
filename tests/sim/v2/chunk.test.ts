import { describe, it, expect } from 'vitest';
import { TerrainId } from '../../../src/sim/data/v2/surfaces';
import {
  CHUNK_SIZE,
  CHUNK_TILES,
  chunkKey,
  generateChunk,
  worldToChunk,
  type WorldChunk,
} from '../../../src/sim/world/chunk';
import { computeVisibility } from '../../../src/sim/world/los';

describe('32x32 WorldChunk and Line-of-Sight', () => {
  it('Review Focus: maps negative world coordinates using Euclidean floor modulo', () => {
    const res = worldToChunk(-1, -33);
    expect(res.cx).toBe(-1);
    expect(res.cy).toBe(-2);
    expect(res.lx).toBe(31);
    expect(res.ly).toBe(31);
    expect(res.idx).toBe(31 * CHUNK_SIZE + 31);
  });

  it('generates deterministic 1024-tile chunks with walkable Sanctuary clearing at (0,0)', () => {
    const a = generateChunk(42, 0, 0);
    const b = generateChunk(42, 0, 0);
    expect(a.terrain.length).toBe(CHUNK_TILES);
    expect(a.terrain).toEqual(b.terrain);
    expect(a.elevation).toEqual(b.elevation);
    expect(a.terrain[0]).toBe(TerrainId.CampArray);
  });

  it('computes visibility and blocks LoS behind StoneWall', () => {
    const chunk = generateChunk(42, 0, 0);
    chunk.terrain.fill(TerrainId.Grass);
    // Place StoneWall at (3, 0)
    chunk.terrain[0 * CHUNK_SIZE + 3] = TerrainId.StoneWall;

    const chunks = new Map<string, WorldChunk>([[chunkKey(0, 0), chunk]]);
    computeVisibility(chunks, 42, 1, 0, 6);

    expect(chunk.visibility[0 * CHUNK_SIZE + 1]).toBe(2); // origin visible
    expect(chunk.visibility[0 * CHUNK_SIZE + 2]).toBe(2); // before wall visible
    expect(chunk.visibility[0 * CHUNK_SIZE + 3]).toBe(2); // wall itself visible
    expect(chunk.visibility[0 * CHUNK_SIZE + 4]).toBe(0); // behind wall occluded
  });
});
