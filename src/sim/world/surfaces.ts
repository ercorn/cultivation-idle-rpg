import {
  SURFACE_REACTIONS,
  SurfaceId,
  type SurfaceIdValue,
} from '../data/v2/surfaces';
import type { EntityTable } from '../entities/entityTable';
import { CHUNK_TILES, getOrCreateChunk, worldToChunk, type WorldChunk } from './chunk';

const MAX_REACTION_CHAIN = 64;
const CARDINAL_DIRS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export interface SurfaceReactionResult {
  nextSurface: SurfaceIdValue;
  burstDamage: number;
  label: string | null;
  affectedCoords: [number, number][];
}

export function applySurfaceReaction(
  chunks: Map<string, WorldChunk>,
  worldSeed: number,
  wx: number,
  wy: number,
  incomingSurface: SurfaceIdValue,
  _entities: EntityTable,
  ttl = 4,
): SurfaceReactionResult {
  if (incomingSurface === SurfaceId.None) {
    return { nextSurface: SurfaceId.None, burstDamage: 0, label: null, affectedCoords: [] };
  }

  const originPos = worldToChunk(wx, wy);
  const originChunk = getOrCreateChunk(chunks, worldSeed, originPos.cx, originPos.cy);
  const existing = originChunk.surface[originPos.idx] as SurfaceIdValue;

  const rule = SURFACE_REACTIONS.find(
    (r) => r.existing === existing && r.incoming === incomingSurface,
  );

  if (!rule) {
    originChunk.surface[originPos.idx] = incomingSurface;
    originChunk.surfaceTtl[originPos.idx] = ttl;
    return {
      nextSurface: incomingSurface,
      burstDamage: 0,
      label: null,
      affectedCoords: [[wx, wy]],
    };
  }

  if (rule.propagateKind === 'none') {
    originChunk.surface[originPos.idx] = rule.resultSurface;
    originChunk.surfaceTtl[originPos.idx] = rule.resultTtl;
    return {
      nextSurface: rule.resultSurface,
      burstDamage: rule.burstDamage,
      label: rule.label,
      affectedCoords: [[wx, wy]],
    };
  }

  // Bounded BFS across connected tiles matching rule.existing
  const visited = new Set<string>();
  const queue: [number, number][] = [[wx, wy]];
  const affected: [number, number][] = [];
  visited.add(`${wx},${wy}`);

  while (queue.length > 0 && affected.length < MAX_REACTION_CHAIN) {
    const [cx, cy] = queue.shift()!;
    const pos = worldToChunk(cx, cy);
    const ch = getOrCreateChunk(chunks, worldSeed, pos.cx, pos.cy);
    if (ch.surface[pos.idx] !== rule.existing) {
      continue;
    }

    ch.surface[pos.idx] = rule.resultSurface;
    ch.surfaceTtl[pos.idx] = rule.resultTtl;
    affected.push([cx, cy]);

    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      visited.add(key);
      const nPos = worldToChunk(nx, ny);
      const nChunk = getOrCreateChunk(chunks, worldSeed, nPos.cx, nPos.cy);
      if (nChunk.surface[nPos.idx] === rule.existing) {
        queue.push([nx, ny]);
      }
    }
  }

  return {
    nextSurface: rule.resultSurface,
    burstDamage: rule.burstDamage,
    label: rule.label,
    affectedCoords: affected,
  };
}

export function tickChunkSurfaces(chunks: Map<string, WorldChunk>): void {
  for (const chunk of chunks.values()) {
    for (let i = 0; i < CHUNK_TILES; i++) {
      const ttl = chunk.surfaceTtl[i]!;
      if (ttl > 0 && ttl < 255) {
        const nextTtl = ttl - 1;
        chunk.surfaceTtl[i] = nextTtl;
        if (nextTtl === 0) {
          chunk.surface[i] = SurfaceId.None;
        }
      }
    }
  }
}
