import { BIOMES_TABLE } from '../../sim/data/v2/biomes';
import { SurfaceId, TerrainId } from '../../sim/data/v2/surfaces';
import { getEntityAt } from '../../sim/entities/entityTable';
import { DISCOVERY_FLAGS, hasFlag } from '../../sim/v2/discovery';
import type { WorldState } from '../../sim/v2/state';
import type { PlayerTurnAction } from '../../sim/v2/turn';
import { getNotableNpcAtTile } from '../../sim/v3/npcs';
import { CHUNK_SIZE, chunkKey, worldToChunk } from '../../sim/world/chunk';
import type { TileCoord } from '../useWorldEngine';

interface InspectorPaneProps {
  world: WorldState;
  selectedTile: TileCoord | null;
  onAction?: (action: PlayerTurnAction) => void;
}

const MUNDANE_TERRAIN_NAMES: Record<number, string> = {
  [TerrainId.Grass]: 'Tall Grass',
  [TerrainId.Dirt]: 'Packed Earth',
  [TerrainId.StoneWall]: 'Stone Wall',
  [TerrainId.Water]: 'Spring Water',
  [TerrainId.Tree]: 'Old Tree',
  [TerrainId.SpiritVein]: 'Humming Stone',
  [TerrainId.RuinFloor]: 'Old Flagstone',
  [TerrainId.Altar]: 'Carved Stone',
  [TerrainId.CampArray]: 'Marked Stones',
};

const AWAKENED_TERRAIN_NAMES: Record<number, string> = {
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

export function InspectorPane({ world, selectedTile, onAction }: InspectorPaneProps) {
  const player = world.entities.slots[0]!;
  const wx = selectedTile?.wx ?? player.wx;
  const wy = selectedTile?.wy ?? player.wy;
  const { cx, cy, lx, ly } = worldToChunk(wx, wy);
  const chunk = world.chunks.get(chunkKey(cx, cy, world.currentPlane));
  const idx = ly * CHUNK_SIZE + lx;

  const hasQi = hasFlag(world, DISCOVERY_FLAGS.QI_SENSED);
  const hasMap = hasFlag(world, DISCOVERY_FLAGS.MAP_ACQUIRED);
  const hasAppraisal = hasFlag(world, DISCOVERY_FLAGS.APPRAISAL_SENSE);
  const hasNpcNetwork = hasFlag(world, DISCOVERY_FLAGS.NPC_NETWORK_KNOWN);

  const terrainId = chunk?.terrain[idx] ?? TerrainId.Grass;
  const elevation = chunk?.elevation[idx] ?? 0;
  const surfaceId = chunk?.surface[idx] ?? SurfaceId.None;
  const surfaceTtl = chunk?.surfaceTtl[idx] ?? 0;
  const qiDensity = chunk?.qiDensity[idx] ?? 0;
  const biomeName = chunk ? BIOMES_TABLE[chunk.biome]?.name ?? 'Wilds' : 'Uncharted';
  const entity = getEntityAt(world.entities, wx, wy);
  const npc = world.currentPlane === 0 ? getNotableNpcAtTile(world.notableNpcs, wx, wy) : null;
  const isAdjacentToPlayer =
    Math.max(Math.abs(wx - player.wx), Math.abs(wy - player.wy)) <= 1;

  const terrainLabel = hasQi
    ? AWAKENED_TERRAIN_NAMES[terrainId] ?? 'Unknown'
    : MUNDANE_TERRAIN_NAMES[terrainId] ?? 'Unknown';

  return (
    <aside className="rounded border border-ink-border bg-ink p-2.5 text-xs">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-semibold text-parchment">Surroundings</span>
        <span className="font-mono text-[11px] text-parchment-muted">
          {hasMap ? `(${wx}, ${wy}) · ` : ''}
          {biomeName}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5 text-[11px] text-parchment-muted">
        <div>
          Ground: <span className="text-parchment">{terrainLabel}</span>
        </div>
        {(hasMap || hasQi) && (
          <div>
            {hasMap && (
              <>
                Elev: <span className="font-mono text-parchment">{elevation}</span>
              </>
            )}
            {hasMap && hasQi && ' · '}
            {hasQi && (
              <>
                Qi <span className="font-mono text-jade">{qiDensity}</span>
              </>
            )}
          </div>
        )}
        {surfaceId !== SurfaceId.None && (
          <div className="col-span-2">
            Condition:{' '}
            <span className="text-parchment">
              {SURFACE_NAMES[surfaceId] ?? 'Unusual'} ({surfaceTtl}t)
            </span>
          </div>
        )}
      </div>

      {entity && (
        <div className="mt-2 rounded border border-ink-border bg-obsidian px-2 py-1.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold capitalize text-gold">
              {entity.kind.replace(/_/g, ' ')}
            </span>
            {hasAppraisal && (
              <span className="font-mono text-parchment">
                HP {entity.hp}/{entity.maxHp}
              </span>
            )}
          </div>
          {hasAppraisal && (
            <div className="mt-0.5 flex items-center justify-between text-parchment-muted">
              <span>
                ATK {entity.atk} · DEF {entity.def}
              </span>
              <span className="text-parchment">{entity.intent.label}</span>
            </div>
          )}
        </div>
      )}

      {npc && (
        <div className="mt-2 rounded border border-purple-400/40 bg-obsidian px-2 py-1.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-purple-200">
              {npc.name} <span className="font-normal text-parchment-muted">({npc.role})</span>
            </span>
            {hasAppraisal && (
              <span className="font-mono text-gold">T{npc.powerTier.toFixed(1)}</span>
            )}
          </div>
          {hasNpcNetwork && (
            <div className="mt-0.5 text-[10px] text-parchment-muted">
              {npc.faction} · Favor {npc.favor} · Grudge {npc.grudge}
            </div>
          )}
          {onAction && isAdjacentToPlayer && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {(['greet', 'gift', 'trade', 'spar'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onAction({ type: 'INTERACT_NPC', npcId: npc.id, interactionKind: kind })}
                  className="rounded border border-ink-border bg-ink px-1.5 py-0.5 capitalize text-parchment hover:border-gold"
                >
                  {kind}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
