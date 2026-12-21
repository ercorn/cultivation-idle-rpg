import { useMemo } from 'react';
import { BIOMES_TABLE } from '../../sim/data/v2/biomes';
import { REALMS_V2 } from '../../sim/data/v2/realms';
import { getEfficiencyPct } from '../../sim/entities/skills';
import { computeAgeYears, DISCOVERY_FLAGS, hasFlag } from '../../sim/v2/discovery';
import type { WorldState } from '../../sim/v2/state';
import { getMacroRegionSummary, getOrBuildMacroAtlas } from '../../sim/v3/worldBridge';

interface StatusBarProps {
  world: WorldState;
  onOpenSettings?: () => void;
}

function computePowerRank(world: WorldState): number {
  const realm = REALMS_V2[world.cultivator.realmIndex] ?? REALMS_V2[0]!;
  const skillSum = Object.values(world.protoSkills).reduce((acc, s) => acc + s.rank, 0);
  const reduction = world.cultivator.comprehension * 150 + skillSum * 420;
  return Math.max(1, realm.powerRankBase - reduction);
}

function hpStateLabel(hp: number, maxHp: number): { label: string; tone: string } {
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (ratio >= 0.75) return { label: 'Healthy', tone: 'text-jade' };
  if (ratio >= 0.35) return { label: 'Wounded', tone: 'text-gold' };
  return { label: 'Critical', tone: 'text-crimson' };
}

function staminaStateLabel(stamina: number, maxStamina: number): { label: string; tone: string } {
  const ratio = maxStamina > 0 ? stamina / maxStamina : 0;
  if (ratio >= 0.7) return { label: 'Rested', tone: 'text-parchment' };
  if (ratio >= 0.3) return { label: 'Tired', tone: 'text-gold' };
  return { label: 'Exhausted', tone: 'text-crimson' };
}

function hungerStateLabel(hunger: number, maxHunger: number): { label: string; tone: string } {
  const ratio = maxHunger > 0 ? hunger / maxHunger : 0;
  if (ratio >= 0.65) return { label: 'Fed', tone: 'text-parchment' };
  if (ratio >= 0.25) return { label: 'Peckish', tone: 'text-gold' };
  return { label: 'Starving', tone: 'text-crimson' };
}

function seasonFromMinutes(worldMinutes: number): string {
  const day = Math.floor(worldMinutes / 1440);
  const seasonIdx = Math.floor((day % 360) / 90);
  return ['Spring', 'Summer', 'Autumn', 'Winter'][seasonIdx] ?? 'Spring';
}

export function StatusBar({ world, onOpenSettings }: StatusBarProps) {
  const player = world.entities.slots[0]!;
  const realm = REALMS_V2[world.cultivator.realmIndex] ?? REALMS_V2[0]!;
  const effPct = getEfficiencyPct(player.stamina, player.maxStamina, world.protoSkills.famine.rank);
  const powerRank = computePowerRank(world);
  const ageYears = computeAgeYears(world);
  const worldMinutes = world.worldMinutes ?? 0;
  const season = seasonFromMinutes(worldMinutes);
  const dayNum = Math.floor(worldMinutes / 1440) + 1;

  const showQi = hasFlag(world, DISCOVERY_FLAGS.QI_SENSED);
  const showPath = hasFlag(world, DISCOVERY_FLAGS.PATH_AWAKENED);
  const showPowerRank = hasFlag(world, DISCOVERY_FLAGS.POWER_RANK_KNOWN);
  const showMap = hasFlag(world, DISCOVERY_FLAGS.MAP_ACQUIRED);
  const showLifespan = hasFlag(world, DISCOVERY_FLAGS.LIFESPAN_AWARE);
  const showEfficiency = hasFlag(world, DISCOVERY_FLAGS.EFFICIENCY_AWARE);
  const showDeviation = hasFlag(world, DISCOVERY_FLAGS.DEVIATION_RISK_KNOWN) || showPath;
  const showExactVitals =
    hasFlag(world, DISCOVERY_FLAGS.FIRST_ANOMALY_SEEN) ||
    hasFlag(world, DISCOVERY_FLAGS.FIRST_HARDSHIP_SKILL) ||
    showQi;

  const atlas = useMemo(() => getOrBuildMacroAtlas(world.worldSeed), [world.worldSeed]);
  const region = useMemo(
    () => getMacroRegionSummary(atlas, player.wx, player.wy),
    [atlas, player.wx, player.wy],
  );
  const regionDist = region.nearestSite
    ? Math.round(
        Math.hypot(region.nearestSite.mx - region.mx, region.nearestSite.my - region.my),
      )
    : null;
  const tacticalBiomeName = BIOMES_TABLE[region.tacticalBiome]?.name ?? 'Wilds';

  const ageLabel = showLifespan
    ? `${ageYears.toFixed(1)}/${world.cultivator.lifespanYears}y`
    : `${Number.isInteger(ageYears) ? ageYears : Math.floor(ageYears)}y`;

  const hpState = hpStateLabel(player.hp, player.maxHp);
  const staminaState = staminaStateLabel(player.stamina, player.maxStamina);
  const hungerState = hungerStateLabel(world.cultivator.hunger, world.cultivator.maxHunger);

  return (
    <header className="sticky top-0 z-20 border-b border-ink-border bg-obsidian/95 px-3 py-2 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {showQi && (
              <span className="rounded border border-gold/40 bg-ink px-2 py-0.5 font-semibold text-gold">
                {showPath ? realm.name : 'Initiate'}
              </span>
            )}
            {showPowerRank && (
              <span className="font-mono text-parchment-muted">
                Power Rank <strong className="text-parchment">#{powerRank.toLocaleString()}</strong>
              </span>
            )}
            <span className="rounded border border-ink-border bg-ink px-2 py-0.5 text-parchment-muted">
              {season} · {world.weather.kind}
              {showQi ? ` · ${world.weather.temperatureC}°C` : ''}
            </span>
            {showMap && world.currentPlane === 0 && region.nearestSite && (
              <span className="rounded border border-jade/30 bg-ink px-2 py-0.5 text-[11px] text-jade">
                {tacticalBiomeName} · {region.nearestSite.name} ({regionDist}m)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-parchment-muted">
            <span>
              Age <strong className="text-parchment">{ageLabel}</strong>
            </span>
            {showMap ? (
              <span>
                Turn <strong className="text-parchment">{world.worldTick}</strong>
              </span>
            ) : (
              <span>
                Day <strong className="text-parchment">{dayNum}</strong>
              </span>
            )}
            {onOpenSettings && (
              <button
                type="button"
                aria-label="Settings"
                onClick={onOpenSettings}
                className="rounded border border-ink-border bg-ink px-2 py-0.5 font-sans text-[11px] text-parchment-muted hover:border-gold/60 hover:text-parchment"
              >
                ⚙ Settings
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[11px] sm:flex sm:flex-wrap">
          <MetricPill
            label="HP"
            value={showExactVitals ? `${player.hp}/${player.maxHp}` : hpState.label}
            tone={hpState.tone}
          />
          {showQi && (
            <MetricPill label="Qi" value={`${player.qi}/${player.qiCap}`} tone="text-gold" />
          )}
          <MetricPill
            label="Stamina"
            value={showExactVitals ? `${player.stamina}/${player.maxStamina}` : staminaState.label}
            tone={staminaState.tone}
          />
          {showEfficiency && (
            <MetricPill
              label="eff%"
              value={`${effPct}%`}
              tone={effPct < 60 ? 'text-crimson' : 'text-jade'}
            />
          )}
          <MetricPill
            label="Hunger"
            value={
              showExactVitals
                ? `${Math.round(world.cultivator.hunger)}/${world.cultivator.maxHunger}`
                : hungerState.label
            }
            tone={hungerState.tone}
          />
          {showDeviation && (
            <MetricPill
              label="Comp / Inst"
              value={`${world.cultivator.comprehension} / ${world.cultivator.instability}%`}
              tone={world.cultivator.instability >= 50 ? 'text-crimson' : 'text-gold'}
            />
          )}
        </div>
      </div>
    </header>
  );
}

function MetricPill({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="flex min-w-[96px] flex-1 items-center justify-between gap-2 rounded border border-ink-border bg-ink px-2 py-1">
      <span className="text-parchment-muted">{label}</span>
      <span className={`font-mono font-semibold ${tone}`}>{value}</span>
    </div>
  );
}
