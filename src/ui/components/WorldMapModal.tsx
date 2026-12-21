import { useEffect, useMemo, useRef, useState } from 'react';
import type { ActiveArcInstance } from '../../sim/v3/arcs';
import {
  MACRO_SIZE,
  MacroBiome,
  verifyLitmusTest,
} from '../../sim/v3/macroAtlas';
import type { NotableNpc } from '../../sim/v3/npcs';
import { worldToMacroCell } from '../../sim/v3/planes';
import { getOrBuildMacroAtlas, getOrBuildWorldHistory } from '../../sim/v3/worldBridge';

type MapLayer = 'biomes' | 'qi' | 'arcane' | 'eldritch' | 'astral';

interface WorldMapModalProps {
  worldSeed: number;
  playerWx: number;
  playerWy: number;
  activeArcs?: readonly ActiveArcInstance[];
  notableNpcs?: readonly NotableNpc[];
  onClose: () => void;
}

const BIOME_COLORS: Readonly<Record<number, [number, number, number]>> = {
  [MacroBiome.Ocean]: [22, 42, 74],
  [MacroBiome.Coast]: [194, 178, 128],
  [MacroBiome.Plains]: [106, 146, 82],
  [MacroBiome.Forest]: [48, 96, 62],
  [MacroBiome.Marsh]: [62, 82, 68],
  [MacroBiome.Desert]: [198, 162, 98],
  [MacroBiome.Tundra]: [190, 208, 220],
  [MacroBiome.Highland]: [124, 114, 108],
  [MacroBiome.Volcanic]: [120, 52, 42],
  [MacroBiome.Archipelago]: [82, 134, 108],
};

export function WorldMapModal({
  worldSeed,
  playerWx,
  playerWy,
  activeArcs = [],
  notableNpcs = [],
  onClose,
}: WorldMapModalProps) {
  const [layer, setLayer] = useState<MapLayer>('biomes');
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [sidebarView, setSidebarView] = useState<'sites' | 'history'>('sites');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const atlas = useMemo(() => getOrBuildMacroAtlas(worldSeed), [worldSeed]);
  const history = useMemo(() => getOrBuildWorldHistory(worldSeed), [worldSeed]);
  const litmus = useMemo(() => verifyLitmusTest(atlas), [atlas]);
  const playerCell = useMemo(
    () => worldToMacroCell(playerWx, playerWy),
    [playerWx, playerWy],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(MACRO_SIZE, MACRO_SIZE);
    const data = img.data;

    for (let i = 0; i < MACRO_SIZE * MACRO_SIZE; i++) {
      const p = i * 4;
      let r = 0;
      let g = 0;
      let b = 0;

      if (layer === 'biomes') {
        if (atlas.river[i]! > 0 && atlas.elevation[i]! > 0) {
          [r, g, b] = [66, 148, 212];
        } else {
          [r, g, b] = BIOME_COLORS[atlas.biome[i]!] ?? [60, 60, 60];
        }
      } else if (layer === 'qi') {
        const v = atlas.qiField[i]!;
        [r, g, b] = [Math.round(v * 0.25), Math.round(v * 0.9), Math.round(v * 0.7)];
      } else if (layer === 'arcane') {
        const v = atlas.arcaneField[i]!;
        [r, g, b] = [Math.round(v * 0.35), Math.round(v * 0.55), v];
      } else if (layer === 'eldritch') {
        const v = atlas.eldritchField[i]!;
        [r, g, b] = [Math.round(v * 0.78), Math.round(v * 0.22), Math.round(v * 0.68)];
      } else {
        const v = atlas.astralField[i]!;
        [r, g, b] = [v, Math.round(v * 0.85), Math.round(v * 0.35)];
      }

      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = 255;
    }

    ctx.putImageData(img, 0, 0);

    // Trade routes connecting allied factions
    ctx.strokeStyle = 'rgba(243, 210, 122, 0.52)';
    ctx.lineWidth = 1;
    for (const route of history.tradeRoutes) {
      ctx.beginPath();
      ctx.moveTo(route.fromMx, route.fromMy);
      ctx.lineTo(route.toMx, route.toMy);
      ctx.stroke();
    }

    // Site markers (with crimson ring if besieged/ruined by history)
    for (const site of atlas.sites) {
      const isSelected = site.id === selectedSiteId;
      const scar = history.siteScars[site.id];
      if (scar === 'besieged' || scar === 'ruined') {
        ctx.strokeStyle = scar === 'ruined' ? '#ef4444' : '#f97316';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(site.mx, site.my, 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = isSelected ? '#ffffff' : '#f3d27a';
      ctx.fillRect(site.mx - (isSelected ? 3 : 2), site.my - (isSelected ? 3 : 2), isSelected ? 6 : 4, isSelected ? 6 : 4);
      if (isSelected) {
        ctx.strokeStyle = '#f3d27a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(site.mx, site.my, 7, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Active World Arc markers (cyan diamonds)
    for (const arc of activeArcs) {
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.moveTo(arc.mx, arc.my - 4);
      ctx.lineTo(arc.mx + 4, arc.my);
      ctx.lineTo(arc.mx, arc.my + 4);
      ctx.lineTo(arc.mx - 4, arc.my);
      ctx.closePath();
      ctx.fill();
    }

    // Notable NPC markers (violet circles)
    for (const npc of notableNpcs) {
      ctx.fillStyle = '#c084fc';
      ctx.beginPath();
      ctx.arc(npc.mx, npc.my, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player marker
    ctx.strokeStyle = '#ff4d4f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(playerCell.mx, playerCell.my, 5, 0, Math.PI * 2);
    ctx.stroke();
  }, [activeArcs, atlas, history, layer, notableNpcs, playerCell, selectedSiteId]);

  const layers: { id: MapLayer; label: string }[] = [
    { id: 'biomes', label: 'Biomes' },
    { id: 'qi', label: 'Qi' },
    { id: 'arcane', label: 'Arcane' },
    { id: 'eldritch', label: 'Eldritch' },
    { id: 'astral', label: 'Astral' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="flex w-full max-w-2xl flex-col gap-3 rounded border border-gold/50 bg-ink p-4 text-xs text-parchment"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-gold">
              Super-Continent Atlas (256×256 Macro Cells · 32,768×32,768 Tiles)
            </h2>
            <p className="text-[11px] text-parchment-muted">
              Seed <span className="font-mono">{worldSeed}</span> · Litmus Test:{' '}
              <span className={litmus.passed ? 'text-jade' : 'text-red-400'}>
                {litmus.passed ? '11/11 PASSED' : `${Object.keys(litmus.checks).length - litmus.missing.length}/11`}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-ink-border bg-obsidian px-2.5 py-1 text-parchment hover:border-gold"
          >
            Close
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {layers.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLayer(l.id)}
              className={`rounded border px-2 py-1 text-[11px] ${
                layer === l.id
                  ? 'border-gold bg-gold/15 text-gold'
                  : 'border-ink-border bg-obsidian text-parchment-muted hover:text-parchment'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <canvas
            ref={canvasRef}
            width={MACRO_SIZE}
            height={MACRO_SIZE}
            className="h-72 w-72 shrink-0 rounded border border-ink-border bg-obsidian [image-rendering:pixelated]"
          />
          <div className="flex-1 space-y-2 overflow-y-auto text-[11px]">
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setSidebarView('sites')}
                className={`rounded border px-2 py-0.5 ${
                  sidebarView === 'sites' ? 'border-gold text-gold' : 'border-ink-border text-parchment-muted'
                }`}
              >
                Sites ({atlas.sites.length})
              </button>
              <button
                type="button"
                onClick={() => setSidebarView('history')}
                className={`rounded border px-2 py-0.5 ${
                  sidebarView === 'history' ? 'border-gold text-gold' : 'border-ink-border text-parchment-muted'
                }`}
              >
                History ({history.simulatedYears}y)
              </button>
            </div>
            {sidebarView === 'sites' ? (
              <>
                <ul className="space-y-1 text-parchment-muted">
                  {atlas.sites.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedSiteId((prev) => (prev === s.id ? null : s.id))}
                        className={`flex w-full justify-between gap-2 rounded px-1 py-0.5 text-left hover:bg-obsidian ${
                          selectedSiteId === s.id ? 'bg-obsidian text-gold' : ''
                        }`}
                      >
                        <span className={selectedSiteId === s.id ? 'text-gold' : 'text-parchment'}>
                          {s.name}
                          {history.siteScars[s.id] && history.siteScars[s.id] !== 'intact'
                            ? ` [${history.siteScars[s.id]}]`
                            : ''}
                        </span>
                        <span className="font-mono">
                          T{s.tier} ({s.mx},{s.my})
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="pt-1 font-semibold text-gold">World Legends</div>
                <ul className="space-y-1 text-parchment-muted">
                  {atlas.legends.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="space-y-2 text-parchment-muted">
                <div className="font-semibold text-gold">Factions ({history.factions.length})</div>
                <ul className="space-y-1">
                  {history.factions.map((f) => (
                    <li key={f.id} className="flex justify-between gap-2">
                      <span className="text-parchment">{f.name}</span>
                      <span className="font-mono capitalize">{f.status}</span>
                    </li>
                  ))}
                </ul>
                <div className="font-semibold text-gold">Chronicle of Ages</div>
                <ul className="space-y-1">
                  {history.chronicle.map((c, i) => (
                    <li key={i}>
                      <span className="font-mono text-gold">Y{c.year}</span> {c.summary}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
