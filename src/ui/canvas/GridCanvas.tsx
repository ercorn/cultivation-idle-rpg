import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { ABILITIES_TABLE } from '../../sim/data/v2/abilities';
import { ABILITIES_V3 } from '../../sim/data/v3/abilities';
import { SurfaceId, TerrainId } from '../../sim/data/v2/surfaces';
import { MAX_ENTITIES, getEntitySlotAt } from '../../sim/entities/entityTable';
import type { WorldState } from '../../sim/v2/state';
import type { PlayerTurnAction } from '../../sim/v2/turn';
import { CHUNK_SIZE, chunkKey, worldToChunk } from '../../sim/world/chunk';
import { PLANE_DEFS } from '../../sim/v3/planes';
import { getNotableNpcAtTile, getNotableNpcBoardCoord } from '../../sim/v3/npcs';
import type { LiveBeatEvent } from '../../sim/v3/liveTick';
import type { TileCoord } from '../useWorldEngine';
import { lungeOffset, snapGuard, strideProgress } from './motionMath';

interface GridCanvasProps {
  world: WorldState;
  selectedTile: TileCoord | null;
  armedAbilityId: string | null;
  onSelectTile: (coord: TileCoord) => void;
  onClearArmedAbility: () => void;
  onAction: (action: PlayerTurnAction) => void;
  beatProgress?: number;
  beatProgressRef?: { readonly current: number };
  moveQueue?: Array<{ wx: number; wy: number }>;
  lastEvents?: LiveBeatEvent[];
  reducedMotion?: boolean;
  onQueueMoveTo?: (wx: number, wy: number) => void;
}

interface FloatingPopup {
  wx: number;
  wy: number;
  text: string;
  color: string;
  bornAt: number;
  durationMs: number;
}

interface VisualStride {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  startedAt: number;
}

interface LungeAnim {
  dirX: number;
  dirY: number;
  bornAt: number;
  durationMs: number;
  amplitudePx: number;
}

const VIEW_COLS = 17;
const VIEW_ROWS = 13;
const TILE_PX = 36;

const TERRAIN_PALETTE: Record<number, { top: string; alt: string; side: string; rim: string }> = {
  [TerrainId.Grass]: { top: '#1e3127', alt: '#1b2c23', side: '#111d17', rim: 'rgba(134, 239, 172, 0.14)' },
  [TerrainId.Dirt]: { top: '#2f271f', alt: '#2a231c', side: '#1b1611', rim: 'rgba(214, 180, 130, 0.12)' },
  [TerrainId.StoneWall]: { top: '#3c434f', alt: '#373d48', side: '#20242b', rim: 'rgba(226, 232, 240, 0.22)' },
  [TerrainId.Water]: { top: '#15344d', alt: '#132f46', side: '#0c1f2e', rim: 'rgba(125, 211, 252, 0.18)' },
  [TerrainId.Tree]: { top: '#1b2d22', alt: '#18291f', side: '#101c15', rim: 'rgba(110, 231, 183, 0.14)' },
  [TerrainId.SpiritVein]: { top: '#163b37', alt: '#143531', side: '#0d2421', rim: 'rgba(94, 234, 212, 0.28)' },
  [TerrainId.RuinFloor]: { top: '#2c2934', alt: '#28252f', side: '#19171e', rim: 'rgba(196, 181, 253, 0.14)' },
  [TerrainId.Altar]: { top: '#3a2d20', alt: '#34281d', side: '#221a12', rim: 'rgba(212, 168, 83, 0.32)' },
  [TerrainId.CampArray]: { top: '#22332f', alt: '#1f2e2b', side: '#131e1c', rim: 'rgba(212, 168, 83, 0.28)' },
};

function tileHash(wx: number, wy: number): number {
  let h = (wx * 374761393 + wy * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  lineWidth = 1.75,
) {
  const len = 7;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x + 2, y + 2 + len);
  ctx.lineTo(x + 2, y + 2);
  ctx.lineTo(x + 2 + len, y + 2);
  // Top-right
  ctx.moveTo(x + size - 2 - len, y + 2);
  ctx.lineTo(x + size - 2, y + 2);
  ctx.lineTo(x + size - 2, y + 2 + len);
  // Bottom-left
  ctx.moveTo(x + 2, y + size - 2 - len);
  ctx.lineTo(x + 2, y + size - 2);
  ctx.lineTo(x + 2 + len, y + size - 2);
  // Bottom-right
  ctx.moveTo(x + size - 2 - len, y + size - 2);
  ctx.lineTo(x + size - 2, y + size - 2);
  ctx.lineTo(x + size - 2, y + size - 2 - len);
  ctx.stroke();
}

function drawShadowEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  alpha = 0.42,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, 0.45);
  ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function GridCanvas({
  world,
  selectedTile,
  armedAbilityId,
  onSelectTile,
  onClearArmedAbility,
  onAction,
  beatProgress = 0,
  beatProgressRef: externalBeatProgressRef,
  moveQueue,
  lastEvents,
  reducedMotion = false,
  onQueueMoveTo,
}: GridCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef(world);
  const selectedRef = useRef(selectedTile);
  const armedRef = useRef(armedAbilityId);
  const beatProgressRef = useRef(beatProgress);
  const moveQueueRef = useRef<Array<{ wx: number; wy: number }>>(moveQueue ?? []);
  const reducedMotionRef = useRef(reducedMotion);
  const [hoverTile, setHoverTile] = useState<TileCoord | null>(null);
  const hoverRef = useRef<TileCoord | null>(null);

  const entityVisualsRef = useRef<Map<number, VisualStride>>(new Map());
  const entityLungesRef = useRef<Map<number, LungeAnim>>(new Map());
  const entityFlashUntilRef = useRef<Map<number, number>>(new Map());
  const traumaRef = useRef(0);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const prevChronicleLenRef = useRef(world.chronicle.length);
  const prevTickRef = useRef(world.worldTick);
  const prevPlayerHpRef = useRef(world.entities.slots[0]?.hp ?? 0);

  worldRef.current = world;
  selectedRef.current = selectedTile;
  armedRef.current = armedAbilityId;
  beatProgressRef.current = externalBeatProgressRef ? externalBeatProgressRef.current : beatProgress;
  moveQueueRef.current = moveQueue ?? [];
  reducedMotionRef.current = reducedMotion;
  hoverRef.current = hoverTile;

  // Trigger attack lunges, blocked bumps, and 80 ms hit-flashes from live beat events
  useEffect(() => {
    if (!lastEvents || lastEvents.length === 0) return;
    const now = performance.now();
    const player = worldRef.current.entities.slots[0];
    if (!player) return;
    const addLunge = (slotIdx: number, tx: number, ty: number, durationMs: number, ampPx: number) => {
      const actor = worldRef.current.entities.slots[slotIdx];
      if (!actor) return;
      const dx = tx - actor.wx;
      const dy = ty - actor.wy;
      const len = Math.hypot(dx, dy) || 1;
      entityLungesRef.current.set(slotIdx, {
        dirX: dx / len,
        dirY: dy / len,
        bornAt: now,
        durationMs,
        amplitudePx: ampPx,
      });
    };
    for (const ev of lastEvents) {
      if (ev.kind === 'hit' || ev.kind === 'crit') {
        if (ev.targetSlot !== 0) {
          addLunge(0, ev.targetWx, ev.targetWy, 200, 0.36 * TILE_PX);
        }
        entityFlashUntilRef.current.set(ev.targetSlot, now + 80);
        if (!reducedMotionRef.current) {
          traumaRef.current = Math.min(1, traumaRef.current + (ev.kind === 'crit' ? 0.55 : 0.28));
        }
      } else if (ev.kind === 'blocked') {
        addLunge(0, ev.wx, ev.wy, 120, 0.16 * TILE_PX);
      }
    }
  }, [lastEvents]);

  // Detect combat/reaction events for screen-shake & floating popups
  useEffect(() => {
    const prevLen = prevChronicleLenRef.current;
    const curLen = world.chronicle.length;
    const now = performance.now();
    const curPlayerHp = world.entities.slots[0]?.hp ?? 0;
    if (curPlayerHp < prevPlayerHpRef.current) {
      entityFlashUntilRef.current.set(0, now + 80);
    }
    prevPlayerHpRef.current = curPlayerHp;

    if (curLen > prevLen || world.worldTick !== prevTickRef.current) {
      const newEntries = world.chronicle.slice(Math.max(0, prevLen));
      for (const entry of newEntries) {
        if (!reducedMotionRef.current && (entry.kind === 'combat' || entry.kind === 'warning')) {
          traumaRef.current = Math.min(1, traumaRef.current + (entry.message.includes('!') ? 0.52 : 0.32));
        }
        if (entry.wx !== undefined && entry.wy !== undefined) {
          const shortText =
            entry.kind === 'combat'
              ? entry.message.replace(/.*for (\d+ dmg).*/, '-$1').slice(0, 18)
              : entry.kind === 'discovery'
                ? 'Discovered!'
                : '';
          if (shortText) {
            popupsRef.current.push({
              wx: entry.wx,
              wy: entry.wy,
              text: shortText,
              color: entry.kind === 'combat' ? '#fca5a5' : '#fcd34d',
              bornAt: now,
              durationMs: 950,
            });
          }
        }
      }
      prevChronicleLenRef.current = curLen;
      prevTickRef.current = world.worldTick;
    }
  }, [world.chronicle, world.worldTick, world.entities]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastFrame = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;
      const tSec = now / 1000;

      const curWorld = worldRef.current;
      const player = curWorld.entities.slots[0]!;
      const halfCols = Math.floor(VIEW_COLS / 2);
      const halfRows = Math.floor(VIEW_ROWS / 2);
      const originWx = player.wx - halfCols;
      const originWy = player.wy - halfRows;

      // Decay trauma & compute quadratic screen-shake
      const isReducedMotion = reducedMotionRef.current;
      if (isReducedMotion) {
        traumaRef.current = 0;
      } else if (traumaRef.current > 0) {
        traumaRef.current = Math.max(0, traumaRef.current - 1.8 * dt);
      }
      const shakeMag = isReducedMotion ? 0 : traumaRef.current * traumaRef.current * 6;
      const shakeX = shakeMag > 0.05 ? Math.sin(tSec * 52) * shakeMag : 0;
      const shakeY = shakeMag > 0.05 ? Math.cos(tSec * 61) * shakeMag : 0;

      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const widthPx = VIEW_COLS * TILE_PX;
      const heightPx = VIEW_ROWS * TILE_PX;
      const targetW = Math.round(widthPx * dpr);
      const targetH = Math.round(heightPx * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#090c10';
      ctx.fillRect(0, 0, widthPx, heightPx);
      ctx.translate(shakeX, shakeY);

      const armedId = armedRef.current;
      const armedV3 = armedId?.startsWith('v3:') ? ABILITIES_V3[armedId.slice(3)] : undefined;
      const armedDef = armedId && !armedId.startsWith('v3:') ? ABILITIES_TABLE[armedId] : undefined;
      const armedRange = armedV3 ? armedV3.targeting.range : armedDef?.range;
      const pPos = worldToChunk(player.wx, player.wy);
      const pElev = curWorld.chunks.get(chunkKey(pPos.cx, pPos.cy, curWorld.currentPlane))?.elevation[pPos.idx] ?? 0;

      // 1. Render 2.5D beveled terrain tiles & procedural features
      for (let row = 0; row < VIEW_ROWS; row++) {
        const wy = originWy + row;
        for (let col = 0; col < VIEW_COLS; col++) {
          const wx = originWx + col;
          const basePx = col * TILE_PX;
          const basePy = row * TILE_PX;

          const { cx, cy, lx, ly } = worldToChunk(wx, wy);
          const chunk = curWorld.chunks.get(chunkKey(cx, cy, curWorld.currentPlane));
          const idx = ly * CHUNK_SIZE + lx;

          if (!chunk) {
            ctx.fillStyle = '#090c10';
            ctx.fillRect(basePx, basePy, TILE_PX, TILE_PX);
            continue;
          }

          const vis = chunk.visibility[idx] ?? 0;
          if (vis === 0) {
            ctx.fillStyle = '#090c10';
            ctx.fillRect(basePx, basePy, TILE_PX, TILE_PX);
            continue;
          }

          const terrainId = chunk.terrain[idx] ?? TerrainId.Grass;
          const elev = chunk.elevation[idx] ?? 0;
          const lift = Math.max(-2, Math.min(3, elev)) * 2.5;
          const pal = TERRAIN_PALETTE[terrainId] ?? TERRAIN_PALETTE[TerrainId.Grass]!;
          const isAlt = ((wx + wy) & 1) === 1;

          const tx = basePx + 1;
          const ty = basePy + 1 - lift;
          const tw = TILE_PX - 2;
          const th = TILE_PX - 2;

          // Extruded south cliff lip for raised tiles
          if (lift > 0) {
            ctx.fillStyle = pal.side;
            ctx.fillRect(tx, ty + th - 1, tw, lift + 2);
          }

          // Main tile top face
          ctx.fillStyle = isAlt ? pal.alt : pal.top;
          ctx.fillRect(tx, ty, tw, th);

          // Top bevel rim / recessed inner shadow
          if (elev < 0) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
            ctx.fillRect(tx, ty, tw, 4);
          } else {
            ctx.fillStyle = pal.rim;
            ctx.fillRect(tx, ty, tw, 1.5);
          }

          // Procedural terrain details (Zero ASCII)
          const h = tileHash(wx, wy);
          if (terrainId === TerrainId.Grass && (h % 3 === 0)) {
            ctx.strokeStyle = 'rgba(79, 168, 137, 0.35)';
            ctx.lineWidth = 1.2;
            const gx = tx + 8 + (h % 14);
            const gy = ty + 14 + ((h >>> 4) % 10);
            ctx.beginPath();
            ctx.moveTo(gx, gy);
            ctx.lineTo(gx - 2, gy - 5);
            ctx.moveTo(gx + 3, gy);
            ctx.lineTo(gx + 5, gy - 4);
            ctx.stroke();
          } else if (terrainId === TerrainId.Dirt && (h % 3 === 0)) {
            ctx.fillStyle = 'rgba(180, 145, 100, 0.22)';
            ctx.fillRect(tx + 7 + (h % 16), ty + 10 + ((h >>> 3) % 14), 3, 2);
          } else if (terrainId === TerrainId.Water) {
            const waveShift = Math.sin(tSec * 2.2 + wx * 0.7) * 2.5;
            ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(tx + 6 + waveShift, ty + 12);
            ctx.lineTo(tx + 17 + waveShift, ty + 12);
            ctx.moveTo(tx + 12 - waveShift, ty + 22);
            ctx.lineTo(tx + 24 - waveShift, ty + 22);
            ctx.stroke();
          } else if (terrainId === TerrainId.RuinFloor) {
            ctx.strokeStyle = 'rgba(196, 181, 253, 0.14)';
            ctx.lineWidth = 1;
            ctx.strokeRect(tx + 4, ty + 4, tw - 8, th - 8);
          } else if (terrainId === TerrainId.StoneWall) {
            // 2.5D extruded stone pillar
            ctx.fillStyle = '#242933';
            ctx.fillRect(tx + 3, ty + 6, tw - 6, th - 6);
            ctx.fillStyle = '#4f5869';
            ctx.fillRect(tx + 3, ty - 5, tw - 6, th - 11);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
            ctx.fillRect(tx + 3, ty - 5, tw - 6, 2);
          } else if (terrainId === TerrainId.Tree) {
            const sway = Math.sin(tSec * 1.6 + wx * 0.9 + wy * 0.4) * 1.1;
            drawShadowEllipse(ctx, tx + tw / 2, ty + th - 6, 10, 0.38);
            ctx.fillStyle = '#5c4033';
            ctx.fillRect(tx + tw / 2 - 2, ty + 14, 4, 11);
            // Layered faceted canopy
            ctx.fillStyle = '#235c45';
            ctx.beginPath();
            ctx.moveTo(tx + tw / 2 + sway, ty - 4);
            ctx.lineTo(tx + tw - 4, ty + 15);
            ctx.lineTo(tx + 4, ty + 15);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#388e6c';
            ctx.beginPath();
            ctx.moveTo(tx + tw / 2 + sway * 1.3, ty - 7);
            ctx.lineTo(tx + tw - 7, ty + 9);
            ctx.lineTo(tx + 7, ty + 9);
            ctx.closePath();
            ctx.fill();
          } else if (terrainId === TerrainId.SpiritVein) {
            const pulse = 0.22 + 0.12 * Math.sin(tSec * 3 + wx);
            ctx.fillStyle = `rgba(94, 234, 212, ${pulse})`;
            ctx.beginPath();
            ctx.arc(tx + tw / 2, ty + th / 2, 11, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#5eead4';
            ctx.beginPath();
            ctx.moveTo(tx + tw / 2, ty + 4);
            ctx.lineTo(tx + tw / 2 + 6, ty + th / 2 + 2);
            ctx.lineTo(tx + tw / 2, ty + th - 5);
            ctx.lineTo(tx + tw / 2 - 6, ty + th / 2 + 2);
            ctx.closePath();
            ctx.fill();
          } else if (terrainId === TerrainId.Altar || terrainId === TerrainId.CampArray) {
            ctx.strokeStyle = 'rgba(212, 168, 83, 0.72)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(tx + tw / 2, ty + th / 2, 9, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Surface overlays with subtle motion
          const surf = chunk.surface[idx] ?? SurfaceId.None;
          if (surf !== SurfaceId.None) {
            if (surf === SurfaceId.Fire) {
              ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
              ctx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);
              const sparkY = ty + th - 6 - ((tSec * 18 + (h % 10)) % 18);
              ctx.fillStyle = '#fde047';
              ctx.fillRect(tx + 8 + (h % 14), sparkY, 2.5, 2.5);
            } else if (surf === SurfaceId.OilMiasma) {
              ctx.fillStyle = 'rgba(92, 45, 16, 0.62)';
              ctx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);
            } else if (surf === SurfaceId.SpiritWater) {
              ctx.fillStyle = 'rgba(56, 189, 248, 0.36)';
              ctx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);
            } else if (surf === SurfaceId.Frost) {
              ctx.fillStyle = 'rgba(186, 230, 253, 0.42)';
              ctx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);
            } else if (surf === SurfaceId.LightningField) {
              ctx.fillStyle = 'rgba(250, 204, 21, 0.32)';
              ctx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);
              ctx.strokeStyle = '#fef08a';
              ctx.lineWidth = 1.3;
              ctx.beginPath();
              ctx.moveTo(tx + 6, ty + 8);
              ctx.lineTo(tx + tw / 2, ty + th / 2);
              ctx.lineTo(tx + tw - 7, ty + th - 7);
              ctx.stroke();
            } else if (surf === SurfaceId.BloodPool) {
              ctx.fillStyle = 'rgba(153, 27, 27, 0.52)';
              ctx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);
            } else if (surf === SurfaceId.MistFog) {
              ctx.fillStyle = 'rgba(148, 163, 184, 0.36)';
              ctx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);
            }
          }

          // Sanctuary Camp anchor ring
          if (wx === curWorld.camp.wx && wy === curWorld.camp.wy) {
            ctx.strokeStyle = '#d4a853';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(tx + tw / 2, ty + th / 2, 11, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Explored Fog-of-War dim
          if (vis === 1) {
            ctx.fillStyle = 'rgba(9, 12, 16, 0.55)';
            ctx.fillRect(tx, ty, tw, th);
          }

          // Armed ability range & hover/selected brackets
          if (armedRange !== undefined) {
            const dist = Math.max(Math.abs(wx - player.wx), Math.abs(wy - player.wy));
            const effectiveRange = armedRange + (!armedV3 && pElev > elev ? 1 : 0);
            if (dist <= effectiveRange) {
              ctx.fillStyle = armedV3 ? 'rgba(34, 211, 238, 0.14)' : 'rgba(212, 168, 83, 0.12)';
              ctx.fillRect(tx, ty, tw, th);
              ctx.strokeStyle = armedV3 ? 'rgba(34, 211, 238, 0.72)' : 'rgba(212, 168, 83, 0.68)';
              ctx.lineWidth = 1;
              ctx.strokeRect(tx + 1, ty + 1, tw - 2, th - 2);
            }
          }

          if (hoverRef.current && hoverRef.current.wx === wx && hoverRef.current.wy === wy) {
            drawCornerBrackets(ctx, tx, ty, tw, 'rgba(79, 168, 137, 0.85)', 1.5);
          }

          if (selectedRef.current && selectedRef.current.wx === wx && selectedRef.current.wy === wy) {
            drawCornerBrackets(ctx, tx, ty, tw, '#e6dfd3', 2);
          }
        }
      }

      // 1b. Dotted jade moveQueue path preview + brass destination diamond
      const queue = moveQueueRef.current;
      if (queue.length > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(79, 168, 137, 0.72)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(
          (player.wx - originWx) * TILE_PX + TILE_PX / 2,
          (player.wy - originWy) * TILE_PX + TILE_PX / 2,
        );
        for (const step of queue) {
          ctx.lineTo(
            (step.wx - originWx) * TILE_PX + TILE_PX / 2,
            (step.wy - originWy) * TILE_PX + TILE_PX / 2,
          );
        }
        ctx.stroke();
        ctx.setLineDash([]);

        const dest = queue[queue.length - 1]!;
        const dxPx = (dest.wx - originWx) * TILE_PX + TILE_PX / 2;
        const dyPx = (dest.wy - originWy) * TILE_PX + TILE_PX / 2;
        ctx.fillStyle = '#d4a853';
        ctx.strokeStyle = '#090c10';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(dxPx, dyPx - 6);
        ctx.lineTo(dxPx + 6, dyPx);
        ctx.lineTo(dxPx, dyPx + 6);
        ctx.lineTo(dxPx - 6, dyPx);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 1c. Pulsing crimson ground threat outline during final 500 ms before strike
      const bp = Math.max(
        0,
        Math.min(1, externalBeatProgressRef ? externalBeatProgressRef.current : beatProgressRef.current),
      );
      if (bp >= 0.5) {
        const pulseAlpha = isReducedMotion ? 0.65 : 0.45 + 0.35 * Math.sin(tSec * 14);
        ctx.save();
        ctx.strokeStyle = `rgba(239, 68, 68, ${pulseAlpha.toFixed(3)})`;
        ctx.fillStyle = `rgba(239, 68, 68, ${(pulseAlpha * 0.22).toFixed(3)})`;
        ctx.lineWidth = 2;
        for (let i = 1; i < MAX_ENTITIES; i++) {
          const ent = curWorld.entities.slots[i];
          if (!ent || ent.hp <= 0) continue;
          if (ent.faction !== 'beast' && ent.faction !== 'rogue') continue;
          if (ent.intent.kind !== 'attack') continue;
          const distToPlayer = Math.max(Math.abs(ent.wx - player.wx), Math.abs(ent.wy - player.wy));
          if (distToPlayer > 1) continue;
          const txCol = ent.intent.targetWx - originWx;
          const tyRow = ent.intent.targetWy - originWy;
          if (txCol < 0 || txCol >= VIEW_COLS || tyRow < 0 || tyRow >= VIEW_ROWS) continue;
          const rx = txCol * TILE_PX + 2;
          const ry = tyRow * TILE_PX + 2;
          ctx.fillRect(rx, ry, TILE_PX - 4, TILE_PX - 4);
          ctx.strokeRect(rx, ry, TILE_PX - 4, TILE_PX - 4);
        }
        ctx.restore();
      }

      // 2. Render eased Duelyst-style unit silhouettes (240 ms cubic ease-out, |Δ| > 2 snap guard)
      const visuals = entityVisualsRef.current;
      const lunges = entityLungesRef.current;
      const flashes = entityFlashUntilRef.current;
      for (let i = 0; i < MAX_ENTITIES; i++) {
        const ent = curWorld.entities.slots[i];
        if (!ent || ent.hp <= 0) {
          visuals.delete(i);
          lunges.delete(i);
          flashes.delete(i);
          continue;
        }

        let drawX = ent.wx;
        let drawY = ent.wy;
        if (isReducedMotion) {
          visuals.set(i, {
            startX: ent.wx,
            startY: ent.wy,
            targetX: ent.wx,
            targetY: ent.wy,
            startedAt: now,
          });
        } else {
          const prev = visuals.get(i);
          if (!prev) {
            visuals.set(i, {
              startX: ent.wx,
              startY: ent.wy,
              targetX: ent.wx,
              targetY: ent.wy,
              startedAt: now,
            });
          } else {
            const p = strideProgress(now - prev.startedAt, 240);
            const curX = prev.startX + (prev.targetX - prev.startX) * p;
            const curY = prev.startY + (prev.targetY - prev.startY) * p;
            if (prev.targetX !== ent.wx || prev.targetY !== ent.wy) {
              const guardedX = snapGuard(curX, ent.wx);
              const guardedY = snapGuard(curY, ent.wy);
              const snapped = guardedX !== curX || guardedY !== curY;
              const next: VisualStride = {
                startX: snapped ? ent.wx : curX,
                startY: snapped ? ent.wy : curY,
                targetX: ent.wx,
                targetY: ent.wy,
                startedAt: now,
              };
              visuals.set(i, next);
              drawX = next.startX;
              drawY = next.startY;
            } else {
              drawX = curX;
              drawY = curY;
            }
          }
        }

        const col = drawX - originWx;
        const row = drawY - originWy;
        if (col < -1 || col >= VIEW_COLS + 1 || row < -1 || row >= VIEW_ROWS + 1) continue;

        const { cx, cy, lx, ly } = worldToChunk(ent.wx, ent.wy);
        const chunk = curWorld.chunks.get(chunkKey(cx, cy, curWorld.currentPlane));
        const vis = chunk?.visibility[ly * CHUNK_SIZE + lx] ?? 0;
        if (i !== 0 && vis < 2) continue;

        const elev = chunk?.elevation[ly * CHUNK_SIZE + lx] ?? 0;
        const lift = Math.max(-2, Math.min(3, elev)) * 2.5;
        const bob = isReducedMotion ? 0 : Math.sin(tSec * 3.2 + i * 1.3) * 1.3;

        let lungeX = 0;
        let lungeY = 0;
        const lunge = lunges.get(i);
        if (lunge) {
          if (isReducedMotion || now - lunge.bornAt > lunge.durationMs) {
            lunges.delete(i);
          } else {
            const off = lungeOffset(now - lunge.bornAt, lunge.durationMs, lunge.amplitudePx);
            lungeX = lunge.dirX * off;
            lungeY = lunge.dirY * off;
          }
        }

        const isFlashing = (flashes.get(i) ?? 0) > now;
        const centerX = col * TILE_PX + TILE_PX / 2 + lungeX;
        const baseY = row * TILE_PX + TILE_PX - 6 - lift + lungeY;

        drawShadowEllipse(ctx, centerX, baseY + 1, 9, 0.48);

        if (i === 0) {
          // Subtle diegetic beat progress arc around player's tile
          if (bp > 0) {
            ctx.save();
            ctx.strokeStyle = 'rgba(212, 168, 83, 0.42)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(
              col * TILE_PX + TILE_PX / 2,
              row * TILE_PX + TILE_PX / 2 - lift,
              15,
              -Math.PI / 2,
              -Math.PI / 2 + Math.PI * 2 * bp,
            );
            ctx.stroke();
            ctx.restore();
          }

          // Player Cultivator silhouette (jade robe + golden shoulder/head + orbiting Qi mote)
          ctx.fillStyle = isFlashing ? '#ffffff' : '#2d7a62';
          ctx.beginPath();
          ctx.moveTo(centerX, baseY - 22 + bob);
          ctx.lineTo(centerX + 9, baseY - 2 + bob);
          ctx.lineTo(centerX - 9, baseY - 2 + bob);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = isFlashing ? '#ffffff' : '#4fa889';
          ctx.beginPath();
          ctx.arc(centerX, baseY - 19 + bob, 4.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#d4a853';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(centerX, baseY - 19 + bob, 5.2, 0, Math.PI * 2);
          ctx.stroke();

          // Orbiting Qi mote
          const qx = centerX + Math.cos(tSec * 2.8) * 11;
          const qy = baseY - 13 + Math.sin(tSec * 2.8) * 4;
          ctx.fillStyle = '#5eead4';
          ctx.beginPath();
          ctx.arc(qx, qy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Enemy silhouette (horned beast or rogue)
          const bodyColor = isFlashing ? '#ffffff' : ent.faction === 'beast' ? '#b83b3b' : '#b88635';
          const accentColor = isFlashing ? '#ffffff' : ent.faction === 'beast' ? '#fca5a5' : '#fde68a';
          ctx.fillStyle = bodyColor;
          ctx.beginPath();
          ctx.moveTo(centerX, baseY - 19 + bob);
          ctx.lineTo(centerX + 9, baseY - 3 + bob);
          ctx.lineTo(centerX - 9, baseY - 3 + bob);
          ctx.closePath();
          ctx.fill();

          // Horns / crest
          ctx.strokeStyle = accentColor;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(centerX - 4, baseY - 17 + bob);
          ctx.lineTo(centerX - 7, baseY - 22 + bob);
          ctx.moveTo(centerX + 4, baseY - 17 + bob);
          ctx.lineTo(centerX + 7, baseY - 22 + bob);
          ctx.stroke();

          // Crisp HP bar
          const hpRatio = Math.max(0, Math.min(1, ent.hp / Math.max(1, ent.maxHp)));
          ctx.fillStyle = '#090c10';
          ctx.fillRect(centerX - 11, baseY + 2, 22, 3.5);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(centerX - 11, baseY + 2, 22 * hpRatio, 3.5);

          if (ent.intent.kind === 'attack') {
            ctx.fillStyle = '#fbbf24';
            ctx.font = 'bold 11px ui-monospace, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('!', centerX + 10, baseY - 22 + bob);
          }
        }
      }

      // 2b. Render upfront-seeded Notable NPCs on Mortal plane (violet-gold cloak tokens)
      if (curWorld.currentPlane === 0) {
        for (let idx = 0; idx < curWorld.notableNpcs.length; idx++) {
          const npc = curWorld.notableNpcs[idx]!;
          const nc = getNotableNpcBoardCoord(npc, idx);
          const col = nc.wx - originWx;
          const row = nc.wy - originWy;
          if (col < 0 || col >= VIEW_COLS || row < 0 || row >= VIEW_ROWS) continue;
          const { cx, cy, lx, ly } = worldToChunk(nc.wx, nc.wy);
          const chunk = curWorld.chunks.get(chunkKey(cx, cy, 0));
          const vis = chunk?.visibility[ly * CHUNK_SIZE + lx] ?? 0;
          if (vis < 2) continue;

          const elev = chunk?.elevation[ly * CHUNK_SIZE + lx] ?? 0;
          const lift = Math.max(-2, Math.min(3, elev)) * 2.5;
          const centerX = col * TILE_PX + TILE_PX / 2;
          const baseY = row * TILE_PX + TILE_PX - 6 - lift;

          drawShadowEllipse(ctx, centerX, baseY + 1, 8, 0.42);
          ctx.fillStyle = '#a855f7';
          ctx.strokeStyle = '#f3d27a';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(centerX, baseY - 19);
          ctx.lineTo(centerX + 8, baseY - 9);
          ctx.lineTo(centerX, baseY - 1);
          ctx.lineTo(centerX - 8, baseY - 9);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#e9d5ff';
          ctx.font = 'bold 8px ui-sans-serif, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(npc.name.split(' ')[0] ?? npc.name, centerX, baseY + 8);
        }
      }

      // 3. Floating combat / discovery popups
      popupsRef.current = popupsRef.current.filter((p) => now - p.bornAt < p.durationMs);
      for (const p of popupsRef.current) {
        const progress = (now - p.bornAt) / p.durationMs;
        const px = (p.wx - originWx) * TILE_PX + TILE_PX / 2;
        const py = (p.wy - originWy) * TILE_PX + 6 - progress * 22;
        ctx.save();
        ctx.globalAlpha = 1 - progress;
        ctx.font = 'bold 11px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, px, py);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const coordFromEvent = (event: MouseEvent<HTMLCanvasElement>): TileCoord | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = (VIEW_COLS * TILE_PX) / Math.max(1, rect.width);
    const scaleY = (VIEW_ROWS * TILE_PX) / Math.max(1, rect.height);
    const col = Math.floor(((event.clientX - rect.left) * scaleX) / TILE_PX);
    const row = Math.floor(((event.clientY - rect.top) * scaleY) / TILE_PX);
    if (col < 0 || col >= VIEW_COLS || row < 0 || row >= VIEW_ROWS) return null;

    const player = world.entities.slots[0]!;
    const originWx = player.wx - Math.floor(VIEW_COLS / 2);
    const originWy = player.wy - Math.floor(VIEW_ROWS / 2);
    return { wx: originWx + col, wy: originWy + row };
  };

  const handleCanvasClick = (event: MouseEvent<HTMLCanvasElement>) => {
    const coord = coordFromEvent(event);
    if (!coord) return;
    onSelectTile(coord);

    if (armedAbilityId) {
      if (armedAbilityId.startsWith('v3:')) {
        onAction({
          type: 'CAST_V3_ABILITY',
          abilityId: armedAbilityId.slice(3),
          targetWx: coord.wx,
          targetWy: coord.wy,
        });
      } else {
        onAction({ type: 'USE_ABILITY', abilityId: armedAbilityId, targetWx: coord.wx, targetWy: coord.wy });
      }
      onClearArmedAbility();
      return;
    }

    const player = world.entities.slots[0]!;
    const dx = coord.wx - player.wx;
    const dy = coord.wy - player.wy;
    if (dx === 0 && dy === 0) return;

    if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
      if (world.currentPlane === 0 && getNotableNpcAtTile(world.notableNpcs, coord.wx, coord.wy)) {
        return;
      }
      const targetSlot = getEntitySlotAt(world.entities, coord.wx, coord.wy);
      if (targetSlot > 0 && world.cultivator.knownAbilities.includes('basic_strike')) {
        onAction({ type: 'USE_ABILITY', abilityId: 'basic_strike', targetWx: coord.wx, targetWy: coord.wy });
        return;
      }
    }

    if (onQueueMoveTo) {
      onQueueMoveTo(coord.wx, coord.wy);
      return;
    }

    if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
      onAction({
        type: 'MOVE',
        dx: dx as -1 | 0 | 1,
        dy: dy as -1 | 0 | 1,
      });
    }
  };

  const planeTint =
    world.currentPlane === 1
      ? 'bg-emerald-500/10 border-emerald-400/40 text-emerald-200'
      : world.currentPlane === 2
        ? 'bg-indigo-500/12 border-indigo-400/40 text-indigo-200'
        : world.currentPlane === 3
          ? 'bg-violet-500/12 border-violet-400/40 text-violet-200'
          : world.currentPlane === 4
            ? 'bg-amber-500/12 border-amber-400/40 text-amber-200'
            : '';

  return (
    <div className="relative flex items-center justify-center overflow-hidden rounded border border-ink-border bg-obsidian p-1">
      {world.currentPlane > 0 && (
        <div
          className={`pointer-events-none absolute left-2 top-2 z-10 rounded border px-2 py-0.5 text-[10px] font-medium backdrop-blur-sm ${planeTint}`}
        >
          {PLANE_DEFS[world.currentPlane].name} · Qi ×{PLANE_DEFS[world.currentPlane].qiMult.toFixed(1)}
        </div>
      )}
      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        onMouseMove={(e) => setHoverTile(coordFromEvent(e))}
        onMouseLeave={() => setHoverTile(null)}
        style={{
          width: '100%',
          maxWidth: `${VIEW_COLS * TILE_PX}px`,
          aspectRatio: `${VIEW_COLS} / ${VIEW_ROWS}`,
        }}
        className="cursor-crosshair touch-manipulation rounded"
      />
    </div>
  );
}
