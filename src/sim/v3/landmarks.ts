import { SurfaceId, TerrainId } from '../data/v2/surfaces';
import { CHUNK_SIZE, cloneChunk, type WorldChunk } from '../world/chunk';
import type { WorldHistory } from './historySim';
import type { MacroAtlas, MacroSiteKind } from './macroAtlas';
import { worldToMacroCell } from './planes';
import { mapMacroBiomeToTacticalBiome } from './worldBridge';

function setTile(
  chunk: WorldChunk,
  lx: number,
  ly: number,
  terrain: number,
  elevation = 0,
  qiBoost = 0,
  surface: number = SurfaceId.None,
  ttl = 0,
): void {
  if (lx < 0 || lx >= CHUNK_SIZE || ly < 0 || ly >= CHUNK_SIZE) return;
  const idx = ly * CHUNK_SIZE + lx;
  chunk.terrain[idx] = terrain;
  chunk.elevation[idx] = elevation;
  chunk.surface[idx] = surface;
  chunk.surfaceTtl[idx] = ttl;
  if (qiBoost > 0) {
    chunk.qiDensity[idx] = Math.min(255, chunk.qiDensity[idx]! + qiBoost);
  }
}

/**
 * Copy-on-write procedural architectural landmark stamper for 32x32 tactical chunks.
 * Projects upfront-generated MacroSite archetypes onto tactical terrain.
 */
export function stampSiteLandmark(chunk: WorldChunk, siteKind: MacroSiteKind): WorldChunk {
  const next = cloneChunk(chunk);
  const mid = 16;

  switch (siteKind) {
    case 'sect':
    case 'river_stronghold': {
      // Courtyard ring with 4 cardinal gates, central altar, flanking spirit veins
      for (let y = mid - 5; y <= mid + 5; y++) {
        for (let x = mid - 5; x <= mid + 5; x++) {
          const onEdge = x === mid - 5 || x === mid + 5 || y === mid - 5 || y === mid + 5;
          const isGate = x === mid || y === mid;
          if (onEdge && !isGate) {
            setTile(next, x, y, TerrainId.StoneWall, 2);
          } else {
            setTile(next, x, y, TerrainId.RuinFloor, 1, 20);
          }
        }
      }
      setTile(next, mid, mid, TerrainId.Altar, 2, 80);
      setTile(next, mid - 3, mid, TerrainId.SpiritVein, 1, 60);
      setTile(next, mid + 3, mid, TerrainId.SpiritVein, 1, 60);
      break;
    }

    case 'magus_academy':
    case 'arcane_city':
    case 'church': {
      // Flagstone plaza + corner pillars + central sanctum altar
      for (let y = mid - 4; y <= mid + 4; y++) {
        for (let x = mid - 4; x <= mid + 4; x++) {
          const isCorner = (x === mid - 4 || x === mid + 4) && (y === mid - 4 || y === mid + 4);
          if (isCorner) {
            setTile(next, x, y, TerrainId.StoneWall, 2);
          } else {
            setTile(next, x, y, TerrainId.RuinFloor, 0, 25);
          }
        }
      }
      setTile(next, mid, mid, TerrainId.Altar, 1, 65);
      break;
    }

    case 'port_metropolis': {
      // Southern harbor water + north-south stone pier
      for (let y = mid + 2; y < CHUNK_SIZE; y++) {
        for (let x = 0; x < CHUNK_SIZE; x++) {
          setTile(next, x, y, TerrainId.Water, -1, 0, SurfaceId.SpiritWater, 255);
        }
      }
      for (let y = mid - 2; y <= mid + 6; y++) {
        setTile(next, mid, y, TerrainId.RuinFloor, 0);
        setTile(next, mid + 1, y, TerrainId.RuinFloor, 0);
      }
      break;
    }

    case 'astral_plateau': {
      // Elevated starlit stone dais
      for (let y = mid - 3; y <= mid + 3; y++) {
        for (let x = mid - 3; x <= mid + 3; x++) {
          setTile(next, x, y, TerrainId.RuinFloor, 2, 45);
        }
      }
      setTile(next, mid, mid, TerrainId.Altar, 3, 100);
      break;
    }

    default: {
      // ancient_ruin, forbidden_zone, planar_rift, berserker_tribe
      for (let y = mid - 3; y <= mid + 3; y++) {
        for (let x = mid - 3; x <= mid + 3; x++) {
          const onRim = x === mid - 3 || x === mid + 3 || y === mid - 3 || y === mid + 3;
          if (onRim && (x + y) % 2 === 0) {
            setTile(next, x, y, TerrainId.StoneWall, 2);
          } else {
            setTile(next, x, y, TerrainId.RuinFloor, 0, 30);
          }
        }
      }
      setTile(next, mid, mid, TerrainId.SpiritVein, 1, 75);
      break;
    }
  }

  return next;
}

/**
 * Projects the enclosing upfront-generated Macro Atlas cell (river channel & sites)
 * onto a tactical 32x32 chunk without mutating the input chunk.
 * Never overwrites the (0,0) origin 4x4 Sanctuary clearing.
 */
export function projectMacroIntoChunk(
  chunk: WorldChunk,
  atlas: MacroAtlas,
  history?: WorldHistory,
): WorldChunk {
  const centerWx = chunk.cx * CHUNK_SIZE + 16;
  const centerWy = chunk.cy * CHUNK_SIZE + 16;
  const cell = worldToMacroCell(centerWx, centerWy);
  let next = cloneChunk(chunk);

  if (!(chunk.cx === 0 && chunk.cy === 0)) {
    next.biome = mapMacroBiomeToTacticalBiome(atlas.biome[cell.idx] ?? 0);
  }

  if (atlas.river[cell.idx]! > 0 && !(chunk.cx === 0 && chunk.cy === 0)) {
    for (let x = 0; x < CHUNK_SIZE; x++) {
      const y = 15 + Math.round(Math.sin(x * 0.25) * 1.5);
      setTile(next, x, y, TerrainId.Water, -1, 10, SurfaceId.SpiritWater, 255);
      setTile(next, x, y + 1, TerrainId.Water, -1, 10, SurfaceId.SpiritWater, 255);
    }
  }

  const site = atlas.sites.find((s) => s.mx === cell.mx && s.my === cell.my);
  if (site && !(chunk.cx === 0 && chunk.cy === 0)) {
    next = stampSiteLandmark(next, site.kind);
    const scar = history?.siteScars[site.id];
    if (scar === 'besieged' || scar === 'ruined') {
      // Deterministically breach outer courtyard walls and leave lingering war scars
      for (let i = 11; i <= 21; i += scar === 'ruined' ? 2 : 4) {
        setTile(next, i, 11, TerrainId.RuinFloor, 0, 0, SurfaceId.OilMiasma, 12);
        setTile(next, 11, i, TerrainId.Dirt, 0);
      }
      if (scar === 'ruined') {
        setTile(next, 16, 16, TerrainId.RuinFloor, 0, 20, SurfaceId.OilMiasma, 16);
      }
    }
  }

  // Guarantee Sanctuary clearing at world origin (0,0) stays untouched
  if (chunk.cx === 0 && chunk.cy === 0) {
    for (let ly = 0; ly < 4; ly++) {
      for (let lx = 0; lx < 4; lx++) {
        setTile(next, lx, ly, TerrainId.Grass, 0);
      }
    }
    next.terrain[0] = TerrainId.CampArray;
  }

  return next;
}
