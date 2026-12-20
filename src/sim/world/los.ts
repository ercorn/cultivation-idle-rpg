import { SurfaceId, isTerrainOpaque } from '../data/v2/surfaces';
import { CHUNK_TILES, getOrCreateChunk, worldToChunk, type WorldChunk } from './chunk';

function castRay(
  chunks: Map<string, WorldChunk>,
  worldSeed: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  maxDistSq: number,
  planeId = 0,
): void {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  let cx = x0;
  let cy = y0;

  while (true) {
    const distSq = (cx - x0) * (cx - x0) + (cy - y0) * (cy - y0);
    if (distSq > maxDistSq) {
      break;
    }

    const pos = worldToChunk(cx, cy);
    const chunk = getOrCreateChunk(chunks, worldSeed, pos.cx, pos.cy, planeId);
    chunk.visibility[pos.idx] = 2;

    const isOrigin = cx === x0 && cy === y0;
    if (!isOrigin) {
      const terrain = chunk.terrain[pos.idx]!;
      const surface = chunk.surface[pos.idx]!;
      if (isTerrainOpaque(terrain) || surface === SurfaceId.MistFog) {
        break;
      }
    }

    if (cx === x1 && cy === y1) {
      break;
    }

    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
}

export function computeVisibility(
  chunks: Map<string, WorldChunk>,
  worldSeed: number,
  originWx: number,
  originWy: number,
  radius: number,
  planeId = 0,
): void {
  // Demote currently visible tiles on the active plane to explored
  const planePrefix = planeId > 0 ? `p${planeId}:` : '';
  for (const [key, chunk] of chunks.entries()) {
    const matchesPlane = planeId > 0 ? key.startsWith(planePrefix) : !key.startsWith('p');
    if (!matchesPlane) continue;
    for (let i = 0; i < CHUNK_TILES; i++) {
      if (chunk.visibility[i] === 2) {
        chunk.visibility[i] = 1;
      }
    }
  }

  const maxDistSq = radius * radius;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > maxDistSq) continue;
      // Cast rays to perimeter or every tile within radius for clean coverage
      if (Math.abs(dx) === radius || Math.abs(dy) === radius || dx * dx + dy * dy >= (radius - 1) * (radius - 1)) {
        castRay(chunks, worldSeed, originWx, originWy, originWx + dx, originWy + dy, maxDistSq, planeId);
      }
    }
  }

  const originPos = worldToChunk(originWx, originWy);
  const originChunk = getOrCreateChunk(chunks, worldSeed, originPos.cx, originPos.cy, planeId);
  originChunk.visibility[originPos.idx] = 2;
}
