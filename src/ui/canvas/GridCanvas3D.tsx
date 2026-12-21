import { useEffect, useRef, useState, type MouseEvent } from 'react';
import * as THREE from 'three';
import { ABILITIES_TABLE } from '../../sim/data/v2/abilities';
import { SurfaceId, TerrainId } from '../../sim/data/v2/surfaces';
import { ABILITIES_V3 } from '../../sim/data/v3/abilities';
import { MAX_ENTITIES, getEntitySlotAt } from '../../sim/entities/entityTable';
import type { WorldState } from '../../sim/v2/state';
import type { PlayerTurnAction } from '../../sim/v2/turn';
import { getNotableNpcAtTile, getNotableNpcBoardCoord } from '../../sim/v3/npcs';
import { PLANE_DEFS } from '../../sim/v3/planes';
import { chunkKey, worldToChunk } from '../../sim/world/chunk';
import type { TileCoord } from '../useWorldEngine';
import { snapGuard, strideProgress } from './motionMath';

export interface GridCanvas3DProps {
  world: WorldState;
  selectedTile: TileCoord | null;
  armedAbilityId: string | null;
  onSelectTile: (coord: TileCoord) => void;
  onClearArmedAbility: () => void;
  onAction: (action: PlayerTurnAction) => void;
  onFallback2D?: () => void;
  beatProgress?: number;
  beatProgressRef?: { readonly current: number };
  reducedMotion?: boolean;
  moveQueue?: Array<{ wx: number; wy: number }>;
  onQueueMoveTo?: (wx: number, wy: number) => void;
}

interface VisualStride3D {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  startedAt: number;
}

const VIEW_COLS = 17;
const VIEW_ROWS = 13;
const MAX_TILES = VIEW_COLS * VIEW_ROWS;

const TERRAIN_HEX: Readonly<Record<number, number>> = {
  [TerrainId.Grass]: 0x264434,
  [TerrainId.Dirt]: 0x45382a,
  [TerrainId.StoneWall]: 0x4d5666,
  [TerrainId.Water]: 0x1b4c73,
  [TerrainId.Tree]: 0x1f3a2a,
  [TerrainId.SpiritVein]: 0x1b635a,
  [TerrainId.RuinFloor]: 0x3b3647,
  [TerrainId.Altar]: 0x5c462e,
  [TerrainId.CampArray]: 0x2c4b44,
};

const SURFACE_HEX: Readonly<Record<number, number>> = {
  [SurfaceId.Fire]: 0xf97316,
  [SurfaceId.OilMiasma]: 0x581c87,
  [SurfaceId.SpiritWater]: 0x38bdf8,
  [SurfaceId.Frost]: 0xbae6fd,
  [SurfaceId.LightningField]: 0xfacc15,
  [SurfaceId.BloodPool]: 0x991b1b,
  [SurfaceId.MistFog]: 0x94a3b8,
};

/**
 * Optional low-poly 3D Three.js diorama board using InstancedMesh batching.
 * Zero changes to src/sim/; gracefully falls back when WebGL is unavailable.
 */
export function GridCanvas3D({
  world,
  selectedTile,
  armedAbilityId,
  onSelectTile,
  onClearArmedAbility,
  onAction,
  onFallback2D,
  beatProgress = 0,
  beatProgressRef: externalBeatProgressRef,
  reducedMotion = false,
  moveQueue,
  onQueueMoveTo,
}: GridCanvas3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const tileMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const tileCoordsRef = useRef<TileCoord[]>([]);
  const worldRef = useRef(world);
  const selectedRef = useRef(selectedTile);
  const armedRef = useRef(armedAbilityId);
  const beatProgressRef = useRef(beatProgress);
  const reducedMotionRef = useRef(reducedMotion);
  const moveQueueRef = useRef<Array<{ wx: number; wy: number }>>(moveQueue ?? []);
  const unitVisualsRef = useRef<Map<number, VisualStride3D>>(new Map());
  const staticDirtyRef = useRef(true);
  const [webglError, setWebglError] = useState(false);

  if (
    worldRef.current !== world ||
    selectedRef.current !== selectedTile ||
    armedRef.current !== armedAbilityId
  ) {
    staticDirtyRef.current = true;
  }
  worldRef.current = world;
  selectedRef.current = selectedTile;
  armedRef.current = armedAbilityId;
  beatProgressRef.current = externalBeatProgressRef ? externalBeatProgressRef.current : beatProgress;
  reducedMotionRef.current = reducedMotion;
  moveQueueRef.current = moveQueue ?? [];

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setWebglError(true);
      return;
    }
    if (!renderer.getContext()) {
      renderer.dispose();
      setWebglError(true);
      return;
    }

    const width = Math.max(320, container.clientWidth || 612);
    const height = Math.round((width * VIEW_ROWS) / VIEW_COLS);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x090c10, 1);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const aspect = width / height;
    const frustum = 9.2;
    const camera = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      0.1,
      100,
    );
    camera.position.set(0, 18, 16);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;
    rendererRef.current = renderer;

    const resizeToContainer = () => {
      const nextWidth = Math.max(320, container.clientWidth || 612);
      const nextHeight = Math.round((nextWidth * VIEW_ROWS) / VIEW_COLS);
      const nextAspect = nextWidth / nextHeight;
      renderer.setSize(nextWidth, nextHeight);
      camera.left = (-frustum * nextAspect) / 2;
      camera.right = (frustum * nextAspect) / 2;
      camera.top = frustum / 2;
      camera.bottom = -frustum / 2;
      camera.updateProjectionMatrix();
    };
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resizeToContainer) : null;
    resizeObserver?.observe(container);

    const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x0f172a, 0.9);
    const sun = new THREE.DirectionalLight(0xfff1d0, 1.35);
    sun.position.set(10, 22, 12);
    scene.add(hemi, sun);

    // Shared low-poly geometries (disposed cleanly on unmount)
    const tileGeo = new THREE.BoxGeometry(0.94, 1, 0.94);
    const treeGeo = new THREE.ConeGeometry(0.36, 1.05, 6);
    const crystalGeo = new THREE.OctahedronGeometry(0.28, 0);
    const surfaceGeo = new THREE.PlaneGeometry(0.88, 0.88);
    surfaceGeo.rotateX(-Math.PI / 2);
    const unitGeo = new THREE.CapsuleGeometry(0.22, 0.36, 4, 8);
    const npcGeo = new THREE.OctahedronGeometry(0.28, 0);
    const highlightGeo = new THREE.PlaneGeometry(0.92, 0.92);
    highlightGeo.rotateX(-Math.PI / 2);

    const tileMat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.05 });
    const treeMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.9 });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x0f766e,
      roughness: 0.25,
      metalness: 0.4,
    });
    const surfaceMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.58 });
    const unitMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.15 });
    const npcMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x581c87,
      roughness: 0.35,
    });
    const highlightMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35 });

    const tileMesh = new THREE.InstancedMesh(tileGeo, tileMat, MAX_TILES);
    const treeMesh = new THREE.InstancedMesh(treeGeo, treeMat, MAX_TILES);
    const crystalMesh = new THREE.InstancedMesh(crystalGeo, crystalMat, MAX_TILES);
    const surfaceMesh = new THREE.InstancedMesh(surfaceGeo, surfaceMat, MAX_TILES);
    const unitMesh = new THREE.InstancedMesh(unitGeo, unitMat, MAX_ENTITIES);
    const npcMesh = new THREE.InstancedMesh(npcGeo, npcMat, MAX_TILES);
    const highlightMesh = new THREE.InstancedMesh(highlightGeo, highlightMat, MAX_TILES);
    tileMeshRef.current = tileMesh;

    scene.add(tileMesh, treeMesh, crystalMesh, surfaceMesh, unitMesh, npcMesh, highlightMesh);

    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const crystalSpots: Array<{ gx: number; gz: number; topY: number; wx: number; wy: number }> = [];
    staticDirtyRef.current = true;
    let rafId = 0;

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      cancelAnimationFrame(rafId);
      setWebglError(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

    const renderFrame = (nowMs: number) => {
      const w = worldRef.current;
      const player = w.entities.slots[0]!;
      const originWx = player.wx - Math.floor(VIEW_COLS / 2);
      const originWy = player.wy - Math.floor(VIEW_ROWS / 2);
      const tSec = nowMs * 0.001;

      const armedId = armedRef.current;
      const armedV3 = armedId?.startsWith('v3:') ? ABILITIES_V3[armedId.slice(3)] : undefined;
      const armedDef = armedId && !armedId.startsWith('v3:') ? ABILITIES_TABLE[armedId] : undefined;
      const armedRange = armedV3 ? armedV3.targeting.range : armedDef?.range;
      const pPos = worldToChunk(player.wx, player.wy);
      const pElev = w.chunks.get(chunkKey(pPos.cx, pPos.cy, w.currentPlane))?.elevation[pPos.idx] ?? 0;

      if (staticDirtyRef.current) {
        let tileCount = 0;
        let treeCount = 0;
        let surfaceCount = 0;
        let highlightCount = 0;
        crystalSpots.length = 0;
        const coords = tileCoordsRef.current;

        for (let row = 0; row < VIEW_ROWS; row++) {
          const wy = originWy + row;
          const gz = row - Math.floor(VIEW_ROWS / 2);
          for (let col = 0; col < VIEW_COLS; col++) {
            const wx = originWx + col;
            const gx = col - Math.floor(VIEW_COLS / 2);
            const pos = worldToChunk(wx, wy);
            const chunk = w.chunks.get(chunkKey(pos.cx, pos.cy, w.currentPlane));
            const vis = chunk?.visibility[pos.idx] ?? 0;
            if (!chunk || vis === 0) continue;

            const terrainId = chunk.terrain[pos.idx] ?? TerrainId.Grass;
            const elev = chunk.elevation[pos.idx] ?? 0;
            const colHeight = Math.max(0.28, 0.55 + elev * 0.22);
            const topY = colHeight - 0.5;

            dummy.position.set(gx, topY - colHeight / 2, gz);
            dummy.scale.set(1, colHeight, 1);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            tileMesh.setMatrixAt(tileCount, dummy.matrix);
            tmpColor.setHex(TERRAIN_HEX[terrainId] ?? 0x264434);
            if (vis === 1) tmpColor.multiplyScalar(0.45);
            tileMesh.setColorAt(tileCount, tmpColor);
            coords[tileCount] = { wx, wy };
            tileCount++;

            if (terrainId === TerrainId.Tree) {
              dummy.position.set(gx, topY + 0.52, gz);
              dummy.scale.set(1, 1, 1);
              dummy.updateMatrix();
              treeMesh.setMatrixAt(treeCount++, dummy.matrix);
            } else if (terrainId === TerrainId.SpiritVein || terrainId === TerrainId.Altar) {
              crystalSpots.push({ gx, gz, topY, wx, wy });
            }

            const surf = chunk.surface[pos.idx] ?? SurfaceId.None;
            if (surf !== SurfaceId.None) {
              dummy.position.set(gx, topY + 0.02, gz);
              dummy.scale.set(1, 1, 1);
              dummy.rotation.set(0, 0, 0);
              dummy.updateMatrix();
              surfaceMesh.setMatrixAt(surfaceCount, dummy.matrix);
              tmpColor.setHex(SURFACE_HEX[surf] ?? 0x94a3b8);
              surfaceMesh.setColorAt(surfaceCount, tmpColor);
              surfaceCount++;
            }

            const isSelected = selectedRef.current?.wx === wx && selectedRef.current?.wy === wy;
            const inRange =
              armedRange !== undefined &&
              Math.max(Math.abs(wx - player.wx), Math.abs(wy - player.wy)) <=
                armedRange + (!armedV3 && pElev > elev ? 1 : 0);
            if (isSelected || inRange) {
              dummy.position.set(gx, topY + 0.04, gz);
              dummy.scale.set(1, 1, 1);
              dummy.rotation.set(0, 0, 0);
              dummy.updateMatrix();
              highlightMesh.setMatrixAt(highlightCount, dummy.matrix);
              tmpColor.setHex(isSelected ? 0xe6dfd3 : armedV3 ? 0x22d3ee : 0xd4a853);
              highlightMesh.setColorAt(highlightCount, tmpColor);
              highlightCount++;
            }
          }
        }

        tileMesh.count = tileCount;
        coords.length = tileCount;
        treeMesh.count = treeCount;
        surfaceMesh.count = surfaceCount;
        highlightMesh.count = highlightCount;
        tileMesh.instanceMatrix.needsUpdate = true;
        if (tileMesh.instanceColor) tileMesh.instanceColor.needsUpdate = true;
        treeMesh.instanceMatrix.needsUpdate = true;
        surfaceMesh.instanceMatrix.needsUpdate = true;
        if (surfaceMesh.instanceColor) surfaceMesh.instanceColor.needsUpdate = true;
        highlightMesh.instanceMatrix.needsUpdate = true;
        if (highlightMesh.instanceColor) highlightMesh.instanceColor.needsUpdate = true;
        staticDirtyRef.current = false;
      }

      for (let i = 0; i < crystalSpots.length; i++) {
        const spot = crystalSpots[i]!;
        dummy.position.set(spot.gx, spot.topY + 0.36 + Math.sin(tSec * 2.4 + spot.wx + spot.wy) * 0.05, spot.gz);
        dummy.scale.set(1, 1.35, 1);
        dummy.rotation.set(0, tSec * 0.9 + spot.wx, 0);
        dummy.updateMatrix();
        crystalMesh.setMatrixAt(i, dummy.matrix);
      }
      crystalMesh.count = crystalSpots.length;
      crystalMesh.instanceMatrix.needsUpdate = true;

      let unitCount = 0;
      const isReducedMotion = reducedMotionRef.current;
      const visuals = unitVisualsRef.current;
      for (let i = 0; i < MAX_ENTITIES; i++) {
        const ent = w.entities.slots[i];
        if (!ent || ent.hp <= 0) {
          visuals.delete(i);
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
            startedAt: nowMs,
          });
        } else {
          const prev = visuals.get(i);
          if (!prev) {
            visuals.set(i, {
              startX: ent.wx,
              startY: ent.wy,
              targetX: ent.wx,
              targetY: ent.wy,
              startedAt: nowMs,
            });
          } else {
            const p = strideProgress(nowMs - prev.startedAt, 240);
            const curX = prev.startX + (prev.targetX - prev.startX) * p;
            const curY = prev.startY + (prev.targetY - prev.startY) * p;
            if (prev.targetX !== ent.wx || prev.targetY !== ent.wy) {
              const guardedX = snapGuard(curX, ent.wx);
              const guardedY = snapGuard(curY, ent.wy);
              const snapped = guardedX !== curX || guardedY !== curY;
              const next: VisualStride3D = {
                startX: snapped ? ent.wx : curX,
                startY: snapped ? ent.wy : curY,
                targetX: ent.wx,
                targetY: ent.wy,
                startedAt: nowMs,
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
        const pos = worldToChunk(ent.wx, ent.wy);
        const ch = w.chunks.get(chunkKey(pos.cx, pos.cy, w.currentPlane));
        const vis = ch?.visibility[pos.idx] ?? 0;
        if (i !== 0 && vis < 2) continue;
        const elev = ch?.elevation[pos.idx] ?? 0;
        const topY = Math.max(0.28, 0.55 + elev * 0.22) - 0.5;
        const bob = isReducedMotion ? 0 : Math.sin(tSec * 3.0 + i) * 0.04;
        dummy.position.set(
          col - Math.floor(VIEW_COLS / 2),
          topY + 0.42 + bob,
          row - Math.floor(VIEW_ROWS / 2),
        );
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        unitMesh.setMatrixAt(unitCount, dummy.matrix);
        tmpColor.setHex(i === 0 ? 0x4fa889 : ent.faction === 'summon' ? 0x22d3ee : 0xef4444);
        unitMesh.setColorAt(unitCount, tmpColor);
        unitCount++;
      }
      unitMesh.count = unitCount;
      unitMesh.instanceMatrix.needsUpdate = true;
      if (unitMesh.instanceColor) unitMesh.instanceColor.needsUpdate = true;

      let npcCount = 0;
      if (w.currentPlane === 0) {
        for (let i = 0; i < w.notableNpcs.length && npcCount < MAX_TILES; i++) {
          const npc = w.notableNpcs[i]!;
          const nc = getNotableNpcBoardCoord(npc, i);
          const col = nc.wx - originWx;
          const row = nc.wy - originWy;
          if (col < 0 || col >= VIEW_COLS || row < 0 || row >= VIEW_ROWS) continue;
          const pos = worldToChunk(nc.wx, nc.wy);
          const ch = w.chunks.get(chunkKey(pos.cx, pos.cy, 0));
          if ((ch?.visibility[pos.idx] ?? 0) < 2) continue;
          const elev = ch?.elevation[pos.idx] ?? 0;
          const topY = Math.max(0.28, 0.55 + elev * 0.22) - 0.5;
          dummy.position.set(
            col - Math.floor(VIEW_COLS / 2),
            topY + 0.46 + Math.sin(tSec * 2.2 + i) * 0.04,
            row - Math.floor(VIEW_ROWS / 2),
          );
          dummy.scale.set(1, 1.3, 1);
          dummy.rotation.set(0, tSec * 0.7 + i, 0);
          dummy.updateMatrix();
          npcMesh.setMatrixAt(npcCount++, dummy.matrix);
        }
      }
      npcMesh.count = npcCount;
      npcMesh.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false);
      tileMesh.dispose();
      treeMesh.dispose();
      crystalMesh.dispose();
      surfaceMesh.dispose();
      unitMesh.dispose();
      npcMesh.dispose();
      highlightMesh.dispose();
      tileGeo.dispose();
      treeGeo.dispose();
      crystalGeo.dispose();
      surfaceGeo.dispose();
      unitGeo.dispose();
      npcGeo.dispose();
      highlightGeo.dispose();
      tileMat.dispose();
      treeMat.dispose();
      crystalMat.dispose();
      surfaceMat.dispose();
      unitMat.dispose();
      npcMat.dispose();
      highlightMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      tileMeshRef.current = null;
      tileCoordsRef.current = [];
      crystalSpots.length = 0;
      rendererRef.current = null;
      cameraRef.current = null;
    };
  }, []);

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const renderer = rendererRef.current;
    const camera = cameraRef.current;
    const tileMesh = tileMeshRef.current;
    if (!renderer || !camera || !tileMesh) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, camera);
    tileMesh.computeBoundingSphere();
    const hits = raycaster.intersectObject(tileMesh, false);
    const instanceId = hits[0]?.instanceId;
    if (instanceId === undefined) return;
    const coord = tileCoordsRef.current[instanceId];
    if (!coord) return;

    const player = world.entities.slots[0]!;
    const { wx, wy } = coord;
    onSelectTile(coord);

    if (armedAbilityId) {
      if (armedAbilityId.startsWith('v3:')) {
        onAction({ type: 'CAST_V3_ABILITY', abilityId: armedAbilityId.slice(3), targetWx: wx, targetWy: wy });
      } else {
        onAction({ type: 'USE_ABILITY', abilityId: armedAbilityId, targetWx: wx, targetWy: wy });
      }
      onClearArmedAbility();
      return;
    }

    const dx = wx - player.wx;
    const dy = wy - player.wy;
    if (dx === 0 && dy === 0) return;

    if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
      if (world.currentPlane === 0 && getNotableNpcAtTile(world.notableNpcs, wx, wy)) {
        return;
      }
      const targetSlot = getEntitySlotAt(world.entities, wx, wy);
      if (targetSlot > 0 && world.cultivator.knownAbilities.includes('basic_strike')) {
        onAction({ type: 'USE_ABILITY', abilityId: 'basic_strike', targetWx: wx, targetWy: wy });
        return;
      }
    }

    if (onQueueMoveTo) {
      onQueueMoveTo(wx, wy);
      return;
    }

    if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
      onAction({ type: 'MOVE', dx: dx as -1 | 0 | 1, dy: dy as -1 | 0 | 1 });
    }
  };

  if (webglError) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded border border-ink-border bg-obsidian p-6 text-center text-xs text-parchment-muted">
        <p>WebGL 3D view is unavailable on this device/browser.</p>
        {onFallback2D && (
          <button
            type="button"
            onClick={onFallback2D}
            className="rounded border border-gold/50 px-3 py-1 text-gold hover:bg-gold/10"
          >
            Switch back to 2.5D
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded border border-ink-border bg-obsidian p-1">
      {world.currentPlane > 0 && (
        <div className="pointer-events-none absolute left-2 top-2 z-10 rounded border border-gold/40 bg-obsidian/80 px-2 py-0.5 text-[10px] font-medium text-gold backdrop-blur-sm">
          {PLANE_DEFS[world.currentPlane].name} · Qi ×{PLANE_DEFS[world.currentPlane].qiMult.toFixed(1)}
        </div>
      )}
      <div
        ref={containerRef}
        onClick={handleClick}
        className="w-full cursor-crosshair touch-manipulation rounded"
      />
    </div>
  );
}
