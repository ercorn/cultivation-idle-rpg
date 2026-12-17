import { BIOMES_TABLE } from '../../sim/data/v2/biomes';
import { SurfaceId, TerrainId } from '../../sim/data/v2/surfaces';
import { getEntityAt } from '../../sim/entities/entityTable';
import type { WorldState } from '../../sim/v2/state';
import { CHUNK_SIZE, chunkKey, worldToChunk } from '../../sim/world/chunk';
import type { TileCoord } from '../useWorldEngine';

interface InspectorPaneProps {
  world: WorldState;
  selectedTile: TileCoord | null;
}

const TERRAIN_NAMES: Record<number, string> = {
  [TerrainId.Grass]: 'Spirit Grass',
  [TerrainId.Dirt]: 'Packed Earth',
  [TerrainId.StoneWall]: 'Stone Wall',
  [TerrainId.Water]: 'Spring Water',
  [TerrainId.Tree]: 'Ancient Tree',
  [TerrainId.SpiritVein]: 'Spirit Vein',
  [TerrainId.RuinFloor]: 'Ruin Flagstone',
  [TerrainId.Altar]: 'Dao Altar',
  [TerrainId.CampArray]: 'Sanctuary Array',
};

const SURFACE_NAMES: Record<number, string> = {
  [SurfaceId.None]: 'None',
  [SurfaceId.Fire]: 'Blazing Fire',
  [SurfaceId.OilMiasma]: 'Oil Miasma',
  [SurfaceId.SpiritWater]: 'Spirit Water',
  [SurfaceId.Frost]: 'Rime Frost',
  [SurfaceId.LightningField]: 'Lightning Field',
  [SurfaceId.BloodPool]: 'Blood Pool',
  [SurfaceId.MistFog]: 'Dense Mist',
};

export function InspectorPane({ world, selectedTile }: InspectorPaneProps) {
  const player = world.entities.slots[0]!;
  const wx = selectedTile?.wx ?? player.wx;
  const wy = selectedTile?.wy ?? player.wy;
  const { cx, cy, lx, ly } = worldToChunk(wx, wy);
  const chunk = world.chunks.get(chunkKey(cx, cy));
  const idx = ly * CHUNK_SIZE + lx;

  const terrainId = chunk?.terrain[idx] ?? TerrainId.Grass;
  const elevation = chunk?.elevation[idx] ?? 0;
  const surfaceId = chunk?.surface[idx] ?? SurfaceId.None;
  const surfaceTtl = chunk?.surfaceTtl[idx] ?? 0;
  const qiDensity = chunk?.qiDensity[idx] ?? 0;
  const biomeName = chunk ? BIOMES_TABLE[chunk.biome]?.name ?? 'Wilds' : 'Uncharted';
  const entity = getEntityAt(world.entities, wx, wy);

  return (
    <aside className="rounded border border-ink-border bg-ink p-2.5 text-xs">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-semibold text-parchment">Tile Inspector</span>
        <span className="font-mono text-[11px] text-parchment-muted">
          ({wx}, {wy}) · {biomeName}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5 text-[11px] text-parchment-muted">
        <div>
          Terrain: <span className="text-parchment">{TERRAIN_NAMES[terrainId] ?? 'Unknown'}</span>
        </div>
        <div>
          Elev: <span className="font-mono text-parchment">{elevation}</span> · Qi{' '}
          <span className="font-mono text-jade">{qiDensity}</span>
        </div>
        <div className="col-span-2">
          Surface:{' '}
          <span className="text-parchment">
            {SURFACE_NAMES[surfaceId] ?? 'None'}
            {surfaceId !== SurfaceId.None ? ` (${surfaceTtl}t)` : ''}
          </span>
        </div>
      </div>

      {entity && (
        <div className="mt-2 rounded border border-ink-border bg-obsidian px-2 py-1.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold capitalize text-gold">
              {entity.kind.replace(/_/g, ' ')}
            </span>
            <span className="font-mono text-parchment">
              HP {entity.hp}/{entity.maxHp}
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-between text-parchment-muted">
            <span>
              ATK {entity.atk} · DEF {entity.def}
            </span>
            <span className="text-parchment">{entity.intent.label}</span>
          </div>
        </div>
      )}
    </aside>
  );
}
