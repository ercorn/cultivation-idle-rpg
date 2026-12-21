import { useState } from 'react';
import { ITEMS_TABLE } from '../../sim/data/v2/items';
import { isTerrainWalkable } from '../../sim/data/v2/surfaces';
import { ABILITIES_V3 } from '../../sim/data/v3/abilities';
import { PATHS_V3 } from '../../sim/data/v3/paths';
import { collectActiveTags, getNormalizedPowerTier } from '../../sim/v3/paths';
import { evaluateTagInteractions } from '../../sim/v3/tagMatrix';
import { chunkKey, worldToChunk } from '../../sim/world/chunk';
import { PRACTICE_DEFS, PROTO_SKILLS, type ProtoSkillId } from '../../sim/data/v2/skills';
import { getSkillXpToNext } from '../../sim/entities/skills';
import type { WorldState } from '../../sim/v2/state';
import type { PlayerTurnAction } from '../../sim/v2/turn';
import { exportWorldString, importWorldString } from '../../storage/exportImport';
import { PLANE_DEFS, type PlaneId } from '../../sim/v3/planes';
import { WorldMapModal } from './WorldMapModal';
import { ARCS_V3 } from '../../sim/data/v3/arcs';

export type DrawerTab = 'skills' | 'bag' | 'camp' | 'chronicle';

interface DrawersProps {
  world: WorldState;
  onAction: (action: PlayerTurnAction) => void;
  onReplaceWorld: (next: WorldState) => void;
  onResetWorld: () => void;
}

export function Drawers({
  world,
  onAction,
  onReplaceWorld,
  onResetWorld,
}: DrawersProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('chronicle');
  const [saveString, setSaveString] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [showWorldMap, setShowWorldMap] = useState(false);
  const [abilityPathFilter, setAbilityPathFilter] = useState<string>('all');

  const tabs: { id: DrawerTab; label: string }[] = [
    { id: 'skills', label: 'Skills' },
    { id: 'bag', label: 'Bag' },
    { id: 'camp', label: 'Camp' },
    { id: 'chronicle', label: 'Chronicle' },
  ];

  const handleExport = () => {
    try {
      setImportError(null);
      setSaveString(exportWorldString(world));
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to export save');
    }
  };

  const handleImport = () => {
    try {
      const parsed = importWorldString(saveString);
      setImportError(null);
      onReplaceWorld(parsed);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Invalid save string');
    }
  };

  return (
    <section className="flex flex-col rounded border border-ink-border bg-ink">
      <div className="flex border-b border-ink-border">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 px-2 py-2 text-xs font-medium transition ${
              activeTab === tab.id
                ? 'border-b-2 border-gold bg-obsidian text-gold'
                : 'text-parchment-muted hover:text-parchment'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="max-h-72 overflow-y-auto p-3 text-xs">
        {activeTab === 'skills' && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1.5 rounded border border-gold/30 bg-obsidian p-2 text-[11px]">
              <div>
                Foundation: <span className="font-mono text-gold">{world.cultivator.foundationQuality}%</span>
              </div>
              <div>
                Body Stage: <span className="font-mono text-jade">{world.cultivator.bodyStage}/4</span>
              </div>
              <div>
                Bloodline:{' '}
                <span className="font-mono text-parchment">
                  {world.cultivator.bloodlineId
                    ? `${world.cultivator.bloodlineId.replace(/_/g, ' ')} (${world.cultivator.bloodlinePurity}%)`
                    : 'Mortal'}
                </span>
              </div>
              <div>
                Digestion: <span className="font-mono text-gold">{world.cultivator.digestionProgress}%</span>
              </div>
              <div>
                Grade: <span className="font-mono text-jade">{world.cultivator.foundationGrade}</span>
              </div>
              <div>
                Stability: <span className="font-mono text-parchment">{world.cultivator.cognitiveStability}%</span>
              </div>
              <div>
                Astral Layer: <span className="font-mono text-gold">{world.cultivator.astralLayer}</span>
              </div>
              <div>
                Power Tier:{' '}
                <span className="font-mono text-gold">
                  {getNormalizedPowerTier(world.cultivator.pathStages).toFixed(1)}/10.0
                </span>
              </div>
              <div>
                Generation: <span className="font-mono text-parchment">#{world.generation}</span>
              </div>
              <div>
                Plane:{' '}
                <span className="font-mono text-jade">
                  {PLANE_DEFS[world.currentPlane].name}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1 rounded border border-ink-border bg-obsidian p-2 text-[11px]">
              <button
                type="button"
                onClick={() => setShowWorldMap(true)}
                className="rounded border border-gold/50 bg-gold/10 px-2 py-0.5 font-medium text-gold hover:bg-gold/20"
              >
                World Map
              </button>
              {([0, 1, 2, 3, 4] as PlaneId[]).map((pid) => (
                <button
                  key={pid}
                  type="button"
                  title={`${PLANE_DEFS[pid].name} (Rec. Tier ${PLANE_DEFS[pid].minRecommendedTier.toFixed(1)})`}
                  onClick={() => onAction({ type: 'SHIFT_PLANE', planeId: pid })}
                  className={`rounded border px-1.5 py-0.5 ${
                    world.currentPlane === pid
                      ? 'border-jade bg-jade/20 text-jade'
                      : 'border-ink-border bg-ink text-parchment-muted hover:text-parchment'
                  }`}
                >
                  P{pid}
                </button>
              ))}
              {world.legacyArchive.length > 0 && (
                <span className="ml-auto font-mono text-parchment-muted">
                  Legacy: {world.legacyArchive.length}
                </span>
              )}
            </div>
            {(() => {
              const activeTags = collectActiveTags(world.cultivator.activePaths);
              const interactions = evaluateTagInteractions(
                activeTags,
                world.cultivator.activePaths.length,
                world.cultivator.bloodlineId ? 1 : 0,
              );
              const player = world.entities.slots[0];
              return (
                <div className="space-y-1.5 rounded border border-ink-border bg-obsidian p-2 text-[11px]">
                  <div className="font-semibold text-gold">Active Traditions</div>
                  <div className="flex flex-wrap gap-1">
                    {world.cultivator.activePaths.map((pid) => {
                      const def = PATHS_V3[pid];
                      const stageIdx = world.cultivator.pathStages[pid] ?? 0;
                      const stageLabel = def?.stages[stageIdx]?.label ?? `Stage ${stageIdx}`;
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => onAction({ type: 'ADVANCE_PATH', pathId: pid })}
                          className="rounded border border-jade/40 bg-ink px-1.5 py-0.5 text-parchment hover:border-gold"
                        >
                          {def?.name ?? pid}: {stageLabel}
                        </button>
                      );
                    })}
                  </div>
                  {(interactions.frictions.length > 0 || interactions.synergies.length > 0) && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {interactions.frictions.map((f) => (
                        <span
                          key={f.id}
                          title={f.description}
                          className="rounded border border-red-500/40 bg-red-950/40 px-1.5 py-0.5 text-red-200"
                        >
                          {f.label}
                        </span>
                      ))}
                      {interactions.synergies.map((s) => (
                        <span
                          key={s.id}
                          title={s.description}
                          className="rounded border border-jade/50 bg-jade/15 px-1.5 py-0.5 text-jade"
                        >
                          {s.label}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-1 pt-1">
                    <span className="font-semibold text-parchment-muted">v3 Abilities</span>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setAbilityPathFilter('all')}
                        className={`rounded border px-1 py-0.5 text-[10px] ${
                          abilityPathFilter === 'all'
                            ? 'border-gold text-gold'
                            : 'border-ink-border text-parchment-muted'
                        }`}
                      >
                        All ({Object.keys(ABILITIES_V3).length})
                      </button>
                      {world.cultivator.activePaths.map((pid) => (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => setAbilityPathFilter(pid)}
                          className={`rounded border px-1 py-0.5 text-[10px] ${
                            abilityPathFilter === pid
                              ? 'border-gold text-gold'
                              : 'border-ink-border text-parchment-muted'
                          }`}
                        >
                          {PATHS_V3[pid]?.name ?? pid}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {Object.values(ABILITIES_V3)
                      .filter((ab) => abilityPathFilter === 'all' || ab.pathId === abilityPathFilter)
                      .map((ab) => {
                      const px = player?.wx ?? 0;
                      const py = player?.wy ?? 0;
                      let target: { wx: number; wy: number } | null = null;
                      if (ab.targeting.shape === 'self') {
                        target = { wx: px, wy: py };
                      } else if (ab.ops.some((o) => o.op === 'DISPLACE' && o.mode === 'blink')) {
                        const candidates = [
                          [px + 1, py],
                          [px - 1, py],
                          [px, py + 1],
                          [px, py - 1],
                        ] as const;
                        for (const [cx, cy] of candidates) {
                          const pos = worldToChunk(cx, cy);
                          const ch = world.chunks.get(chunkKey(pos.cx, pos.cy));
                          if (ch && isTerrainWalkable(ch.terrain[pos.idx]!)) {
                            target = { wx: cx, wy: cy };
                            break;
                          }
                        }
                      } else if (ab.ops.some((o) => o.op === 'SUMMON_ENTITY')) {
                        target = { wx: px + 1, wy: py };
                      } else {
                        let bestDist = Infinity;
                        for (let i = 1; i < world.entities.slots.length; i++) {
                          const e = world.entities.slots[i];
                          if (!e || e.hp <= 0 || e.faction === 'summon') continue;
                          const dist = Math.max(Math.abs(e.wx - px), Math.abs(e.wy - py));
                          if (dist <= ab.targeting.range && dist < bestDist) {
                            bestDist = dist;
                            target = { wx: e.wx, wy: e.wy };
                          }
                        }
                      }
                      const disabled = target === null;
                      return (
                        <button
                          key={ab.id}
                          type="button"
                          disabled={disabled}
                          title={disabled ? 'No target in range' : `${ab.name} (${ab.slot})`}
                          onClick={() => {
                            if (!target) return;
                            onAction({
                              type: 'CAST_V3_ABILITY',
                              abilityId: ab.id,
                              targetWx: target.wx,
                              targetWy: target.wy,
                            });
                          }}
                          className={`rounded border border-ink-border bg-ink px-1.5 py-0.5 ${
                            disabled
                              ? 'cursor-not-allowed text-parchment-muted/50'
                              : 'text-parchment hover:border-gold'
                          }`}
                        >
                          {ab.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
            {(Object.keys(PROTO_SKILLS) as ProtoSkillId[]).map((id) => {
              const def = PROTO_SKILLS[id];
              const state = world.protoSkills[id];
              const xpToNext = getSkillXpToNext(id, state.rank);
              const pct = Math.min(100, Math.round((state.xp / Math.max(1, xpToNext)) * 100));
              return (
                <div key={id} className="rounded border border-ink-border bg-obsidian p-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-parchment">
                      {def.name} <span className="text-gold">Rank {state.rank}</span>
                    </span>
                    <span className="font-mono text-[11px] text-parchment-muted">
                      {state.xp}/{xpToNext} XP
                    </span>
                  </div>
                  <div className="my-1 h-1.5 w-full overflow-hidden rounded-full bg-ink">
                    <div className="h-full bg-jade" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-[11px] text-parchment-muted">{def.perkPerRank}</p>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'bag' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded border border-ink-border bg-obsidian px-2.5 py-1.5">
              <span className="text-parchment-muted">Spirit Stones</span>
              <span className="font-mono font-semibold text-gold">{world.inventory.spiritStones}</span>
            </div>

            <div className="rounded border border-ink-border bg-obsidian px-2.5 py-1.5 text-[11px] text-parchment-muted">
              <div>
                Weapon:{' '}
                <span className="text-parchment">
                  {world.cultivator.equippedWeaponId
                    ? `${ITEMS_TABLE[world.cultivator.equippedWeaponId]?.name ?? world.cultivator.equippedWeaponId} (${world.cultivator.weaponDurability} dp)`
                    : 'Unarmed'}
                </span>
              </div>
              <div>
                Armor:{' '}
                <span className="text-parchment">
                  {world.cultivator.equippedArmorId
                    ? `${ITEMS_TABLE[world.cultivator.equippedArmorId]?.name ?? world.cultivator.equippedArmorId} (${world.cultivator.armorDurability} dp)`
                    : 'None'}
                </span>
              </div>
            </div>

            {Object.entries(world.inventory.items)
              .filter(([, count]) => count > 0)
              .map(([itemId, count]) => {
                const def = ITEMS_TABLE[itemId];
                return (
                  <div
                    key={itemId}
                    className="flex items-center justify-between gap-2 rounded border border-ink-border bg-obsidian px-2.5 py-1.5"
                  >
                    <div>
                      <div className="font-medium text-parchment">
                        {def?.name ?? itemId}{' '}
                        <span className="font-mono text-parchment-muted">×{count}</span>
                      </div>
                      {def && <div className="text-[11px] text-parchment-muted">{def.description}</div>}
                    </div>
                    {def?.kind !== 'material' && (
                      <button
                        type="button"
                        onClick={() => onAction({ type: 'USE_ITEM', itemId })}
                        className="rounded border border-jade/40 px-2 py-1 text-[11px] text-jade hover:border-jade"
                      >
                        {def?.kind === 'weapon' || def?.kind === 'armor' ? 'Equip' : 'Use'}
                      </button>
                    )}
                  </div>
                );
              })}
          </div>
        )}

        {activeTab === 'camp' && (
          <div className="space-y-2">
            <div className="rounded border border-ink-border bg-obsidian px-2.5 py-1.5 text-[11px] text-parchment-muted">
              Sanctuary Anchor: <span className="font-mono text-parchment">({world.camp.wx}, {world.camp.wy})</span>
            </div>

            {world.camp.discoveredPractices.map((practiceId) => {
              const def = PRACTICE_DEFS[practiceId];
              const isActive = world.camp.practiceId === practiceId;
              return (
                <button
                  key={practiceId}
                  type="button"
                  onClick={() => onAction({ type: 'SET_CAMP_PRACTICE', practiceId })}
                  className={`w-full rounded border p-2 text-left transition ${
                    isActive
                      ? 'border-gold bg-gold/10 text-parchment'
                      : 'border-ink-border bg-obsidian text-parchment-muted hover:text-parchment'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-parchment">{def.name}</span>
                    {isActive && <span className="text-[11px] text-gold">Active Offline</span>}
                  </div>
                  <p className="mt-0.5 text-[11px] text-parchment-muted">{def.description}</p>
                </button>
              );
            })}
          </div>
        )}

        {activeTab === 'chronicle' && (
          <div className="space-y-2.5">
            <div className="space-y-1">
              {[...world.chronicle].reverse().slice(0, 12).map((entry, idx) => (
                <div
                  key={`${entry.tick}-${idx}`}
                  className="rounded border border-ink-border bg-obsidian px-2 py-1 text-[11px]"
                >
                  <span className="mr-1.5 font-mono text-parchment-muted">[T{entry.tick}]</span>
                  <span
                    className={
                      entry.kind === 'combat'
                        ? 'text-crimson'
                        : entry.kind === 'discovery'
                          ? 'text-gold'
                          : entry.kind === 'weather'
                            ? 'text-jade'
                            : 'text-parchment'
                    }
                  >
                    {entry.message}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 rounded border border-ink-border bg-obsidian p-2 text-[11px]">
              <div className="font-semibold text-gold">Notable Figures ({world.notableNpcs.length})</div>
              {world.notableNpcs.map((npc) => (
                <div key={npc.id} className="flex flex-wrap items-center justify-between gap-1 border-b border-ink-border/50 pb-1 last:border-0 last:pb-0">
                  <div>
                    <span className="font-medium text-parchment">{npc.name}</span>{' '}
                    <span className="text-parchment-muted">({npc.role} · T{npc.powerTier.toFixed(1)})</span>
                    <div className="text-[10px] text-parchment-muted">
                      Favor {npc.favor} · Grudge {npc.grudge} · Memories {npc.memories.length}
                    </div>
                  </div>
                  <div className="flex gap-1">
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
                </div>
              ))}
            </div>

            {world.activeArcs.length > 0 && (
              <div className="space-y-1.5 rounded border border-jade/40 bg-obsidian p-2 text-[11px]">
                <div className="font-semibold text-jade">Active World Arcs ({world.activeArcs.length})</div>
                {world.activeArcs.map((arc) => {
                  const def = ARCS_V3[arc.arcDefId];
                  const stage = def?.stages[arc.stageIndex];
                  if (!def || !stage) return null;
                  return (
                    <div key={arc.id} className="space-y-1 border-b border-ink-border/50 pb-1 last:border-0 last:pb-0">
                      <div className="font-medium text-parchment">
                        {def.name} <span className="text-parchment-muted">— {stage.label}</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {stage.choices.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => onAction({ type: 'RESOLVE_ARC_CHOICE', arcInstanceId: arc.id, choiceId: c.id })}
                            className="rounded border border-jade/50 bg-ink px-1.5 py-0.5 text-jade hover:border-gold hover:text-gold"
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="rounded border border-ink-border bg-obsidian p-2">
              <div className="mb-1.5 font-semibold text-parchment">Export / Import (CIRPG2:)</div>
              <textarea
                value={saveString}
                onChange={(e) => setSaveString(e.target.value)}
                rows={2}
                placeholder="Paste CIRPG2: save string..."
                className="w-full rounded border border-ink-border bg-ink p-1.5 font-mono text-[11px] text-parchment"
              />
              {importError && <p className="mt-1 text-[11px] text-crimson">{importError}</p>}
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleExport}
                  className="rounded border border-jade/50 px-2 py-1 text-[11px] text-jade"
                >
                  Export Save
                </button>
                <button
                  type="button"
                  onClick={handleImport}
                  className="rounded border border-gold/50 px-2 py-1 text-[11px] text-gold"
                >
                  Import Save
                </button>
                <button
                  type="button"
                  onClick={onResetWorld}
                  className="ml-auto rounded border border-crimson/50 px-2 py-1 text-[11px] text-crimson"
                >
                  New World
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      {showWorldMap && (
        <WorldMapModal
          worldSeed={world.worldSeed}
          playerWx={world.entities.slots[0]?.wx ?? 0}
          playerWy={world.entities.slots[0]?.wy ?? 0}
          activeArcs={world.activeArcs}
          notableNpcs={world.notableNpcs}
          onClose={() => setShowWorldMap(false)}
        />
      )}
    </section>
  );
}
