import { useEffect, useRef, type MouseEvent } from 'react';
import { ABILITIES_TABLE } from '../../sim/data/v2/abilities';
import { SurfaceId, TerrainId } from '../../sim/data/v2/surfaces';
import { MAX_ENTITIES, getEntitySlotAt } from '../../sim/entities/entityTable';
import type { WorldState } from '../../sim/v2/state';
import type { PlayerTurnAction } from '../../sim/v2/turn';
import { CHUNK_SIZE, chunkKey, worldToChunk } from '../../sim/world/chunk';
import type { TileCoord } from '../useWorldEngine';

interface GridCanvasProps {
  world: WorldState;
  selectedTile: TileCoord | null;
  armedAbilityId: string | null;
  onSelectTile: (coord: TileCoord) => void;
  onClearArmedAbility: () => void;
  onAction: (action: PlayerTurnAction) => void;
}

const VIEW_COLS = 17;
const VIEW_ROWS = 13;
const TILE_PX = 32;

const TERRAIN_STYLE: Record<number, { fill: string; glyph: string; glyphColor: string }> = {
  [TerrainId.Grass]: { fill: '#1a261f', glyph: '.', glyphColor: '#365242' },
  [TerrainId.Dirt]: { fill: '#26201a', glyph: ',', glyphColor: '#5c4b3b' },
  [TerrainId.StoneWall]: { fill: '#2c313a', glyph: '#', glyphColor: '#6f798a' },
  [TerrainId.Water]: { fill: '#132a3e', glyph: '~', glyphColor: '#3b7ea8' },
  [TerrainId.Tree]: { fill: '#172b1e', glyph: '♣', glyphColor: '#4fa889' },
  [TerrainId.SpiritVein]: { fill: '#18332f', glyph: '✦', glyphColor: '#5eead4' },
  [TerrainId.RuinFloor]: { fill: '#25232b', glyph: '·', glyphColor: '#6f6b7d' },
  [TerrainId.Altar]: { fill: '#33281d', glyph: 'Ω', glyphColor: '#d4a853' },
  [TerrainId.CampArray]: { fill: '#1f2b29', glyph: '☼', glyphColor: '#d4a853' },
};

const SURFACE_OVERLAY: Record<number, string> = {
  [SurfaceId.Fire]: 'rgba(239, 68, 68, 0.42)',
  [SurfaceId.OilMiasma]: 'rgba(120, 53, 15, 0.48)',
  [SurfaceId.SpiritWater]: 'rgba(56, 189, 248, 0.36)',
  [SurfaceId.Frost]: 'rgba(186, 230, 253, 0.42)',
  [SurfaceId.LightningField]: 'rgba(250, 204, 21, 0.38)',
  [SurfaceId.BloodPool]: 'rgba(153, 27, 27, 0.45)',
  [SurfaceId.MistFog]: 'rgba(148, 163, 184, 0.35)',
};

export function GridCanvas({
  world,
  selectedTile,
  armedAbilityId,
  onSelectTile,
  onClearArmedAbility,
  onAction,
}: GridCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const player = world.entities.slots[0]!;
  const halfCols = Math.floor(VIEW_COLS / 2);
  const halfRows = Math.floor(VIEW_ROWS / 2);
  const originWx = player.wx - halfCols;
  const originWy = player.wy - halfRows;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const widthPx = VIEW_COLS * TILE_PX;
    const heightPx = VIEW_ROWS * TILE_PX;
    canvas.width = Math.round(widthPx * dpr);
    canvas.height = Math.round(heightPx * dpr);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, widthPx, heightPx);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '14px ui-monospace, SFMono-Regular, Menlo, monospace';

    const armedDef = armedAbilityId ? ABILITIES_TABLE[armedAbilityId] : undefined;

    const pPos = worldToChunk(player.wx, player.wy);
    const pElev = world.chunks.get(chunkKey(pPos.cx, pPos.cy))?.elevation[pPos.idx] ?? 0;

    for (let row = 0; row < VIEW_ROWS; row++) {
      const wy = originWy + row;
      for (let col = 0; col < VIEW_COLS; col++) {
        const wx = originWx + col;
        const px = col * TILE_PX;
        const py = row * TILE_PX;

        const { cx, cy, lx, ly } = worldToChunk(wx, wy);
        const chunk = world.chunks.get(chunkKey(cx, cy));
        const idx = ly * CHUNK_SIZE + lx;

        if (!chunk) {
          ctx.fillStyle = '#0a0d12';
          ctx.fillRect(px, py, TILE_PX, TILE_PX);
          continue;
        }

        const vis = chunk.visibility[idx] ?? 0;
        if (vis === 0) {
          ctx.fillStyle = '#0a0d12';
          ctx.fillRect(px, py, TILE_PX, TILE_PX);
          continue;
        }

        const terrainId = chunk.terrain[idx] ?? TerrainId.Grass;
        const style = TERRAIN_STYLE[terrainId] ?? TERRAIN_STYLE[TerrainId.Grass]!;
        ctx.fillStyle = style.fill;
        ctx.fillRect(px, py, TILE_PX, TILE_PX);

        const elev = chunk.elevation[idx] ?? 0;
        if (elev > 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
          ctx.fillRect(px, py, TILE_PX, TILE_PX);
        } else if (elev < 0) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
          ctx.fillRect(px, py, TILE_PX, TILE_PX);
        }

        ctx.fillStyle = style.glyphColor;
        ctx.fillText(style.glyph, px + TILE_PX / 2, py + TILE_PX / 2);

        const surf = chunk.surface[idx] ?? SurfaceId.None;
        if (surf !== SurfaceId.None && SURFACE_OVERLAY[surf]) {
          ctx.fillStyle = SURFACE_OVERLAY[surf];
          ctx.fillRect(px + 2, py + 2, TILE_PX - 4, TILE_PX - 4);
        }

        if (wx === world.camp.wx && wy === world.camp.wy) {
          ctx.strokeStyle = '#d4a853';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(px + 3, py + 3, TILE_PX - 6, TILE_PX - 6);
        }

        if (vis === 1) {
          ctx.fillStyle = 'rgba(10, 13, 18, 0.52)';
          ctx.fillRect(px, py, TILE_PX, TILE_PX);
        }

        if (armedDef) {
          const dist = Math.max(Math.abs(wx - player.wx), Math.abs(wy - player.wy));
          const effectiveRange = armedDef.range + (pElev > elev ? 1 : 0);
          if (dist <= effectiveRange) {
            ctx.strokeStyle = 'rgba(212, 168, 83, 0.55)';
            ctx.lineWidth = 1;
            ctx.strokeRect(px + 1, py + 1, TILE_PX - 2, TILE_PX - 2);
          }
        }

        if (selectedTile && selectedTile.wx === wx && selectedTile.wy === wy) {
          ctx.strokeStyle = '#e6dfd3';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(px + 1, py + 1, TILE_PX - 2, TILE_PX - 2);
        }
      }
    }

    for (let i = 0; i < MAX_ENTITIES; i++) {
      const ent = world.entities.slots[i];
      if (!ent || ent.hp <= 0) continue;
      const col = ent.wx - originWx;
      const row = ent.wy - originWy;
      if (col < 0 || col >= VIEW_COLS || row < 0 || row >= VIEW_ROWS) continue;

      const { cx, cy, lx, ly } = worldToChunk(ent.wx, ent.wy);
      const chunk = world.chunks.get(chunkKey(cx, cy));
      const vis = chunk?.visibility[ly * CHUNK_SIZE + lx] ?? 0;
      if (i !== 0 && vis < 2) continue;

      const px = col * TILE_PX;
      const py = row * TILE_PX;

      ctx.fillStyle = i === 0 ? '#4fa889' : ent.faction === 'beast' ? '#c94a4a' : '#d4a853';
      ctx.beginPath();
      ctx.arc(px + TILE_PX / 2, py + TILE_PX / 2, TILE_PX * 0.34, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0e1116';
      ctx.font = 'bold 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      const label = i === 0 ? '@' : ent.kind.slice(0, 1).toUpperCase();
      ctx.fillText(label, px + TILE_PX / 2, py + TILE_PX / 2 + 1);

      if (i !== 0) {
        const hpRatio = Math.max(0, Math.min(1, ent.hp / Math.max(1, ent.maxHp)));
        ctx.fillStyle = '#0e1116';
        ctx.fillRect(px + 4, py + TILE_PX - 5, TILE_PX - 8, 3);
        ctx.fillStyle = '#c94a4a';
        ctx.fillRect(px + 4, py + TILE_PX - 5, (TILE_PX - 8) * hpRatio, 3);

        if (ent.intent.kind === 'attack') {
          ctx.fillStyle = '#f59e0b';
          ctx.font = 'bold 10px ui-monospace, monospace';
          ctx.fillText('!', px + TILE_PX - 6, py + 7);
        }
      }
    }

    ctx.restore();
  }, [world, selectedTile, armedAbilityId, originWx, originWy, player.wx, player.wy]);

  const handleCanvasClick = (event: MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = (VIEW_COLS * TILE_PX) / Math.max(1, rect.width);
    const scaleY = (VIEW_ROWS * TILE_PX) / Math.max(1, rect.height);
    const col = Math.floor(((event.clientX - rect.left) * scaleX) / TILE_PX);
    const row = Math.floor(((event.clientY - rect.top) * scaleY) / TILE_PX);
    if (col < 0 || col >= VIEW_COLS || row < 0 || row >= VIEW_ROWS) return;

    const targetWx = originWx + col;
    const targetWy = originWy + row;
    onSelectTile({ wx: targetWx, wy: targetWy });

    if (armedAbilityId) {
      onAction({ type: 'USE_ABILITY', abilityId: armedAbilityId, targetWx, targetWy });
      onClearArmedAbility();
      return;
    }

    const dx = targetWx - player.wx;
    const dy = targetWy - player.wy;
    if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx !== 0 || dy !== 0)) {
      const targetSlot = getEntitySlotAt(world.entities, targetWx, targetWy);
      if (targetSlot !== -1 && targetSlot !== 0 && world.cultivator.knownAbilities.includes('basic_strike')) {
        onAction({ type: 'USE_ABILITY', abilityId: 'basic_strike', targetWx, targetWy });
      } else {
        onAction({
          type: 'MOVE',
          dx: dx as -1 | 0 | 1,
          dy: dy as -1 | 0 | 1,
        });
      }
    }
  };

  return (
    <div className="relative flex items-center justify-center overflow-hidden rounded border border-ink-border bg-obsidian p-1">
      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        style={{ width: '100%', maxWidth: `${VIEW_COLS * TILE_PX}px`, aspectRatio: `${VIEW_COLS} / ${VIEW_ROWS}` }}
        className="cursor-crosshair touch-manipulation rounded"
      />
    </div>
  );
}
