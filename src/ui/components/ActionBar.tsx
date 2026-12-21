import { ABILITIES_TABLE } from '../../sim/data/v2/abilities';
import { ABILITIES_V3 } from '../../sim/data/v3/abilities';
import { REALMS_V2 } from '../../sim/data/v2/realms';
import type { WorldState } from '../../sim/v2/state';
import type { PlayerTurnAction } from '../../sim/v2/turn';

interface ActionBarProps {
  world: WorldState;
  armedAbilityId: string | null;
  onArmAbility: (abilityId: string | null) => void;
  onAction: (action: PlayerTurnAction) => void;
}

export function ActionBar({
  world,
  armedAbilityId,
  onArmAbility,
  onAction,
}: ActionBarProps) {
  const player = world.entities.slots[0]!;
  const known = world.cultivator.knownAbilities
    .map((id) => ABILITIES_TABLE[id])
    .filter((def): def is NonNullable<typeof def> => Boolean(def))
    .slice(0, 4);

  return (
    <section className="rounded border border-ink-border bg-ink p-2.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-parchment-muted">
        <div className="flex items-center gap-2 font-mono">
          <span>
            Move: <strong className="text-parchment">{world.turnEconomy.movePoints}</strong>/
            {world.turnEconomy.maxMovePoints}
          </span>
          <span className={world.turnEconomy.hasAction ? 'text-jade' : 'text-parchment-muted/50'}>
            [Action]
          </span>
          <span className={world.turnEconomy.hasSwift ? 'text-gold' : 'text-parchment-muted/50'}>
            [Swift]
          </span>
        </div>
        {armedAbilityId && (
          <span className="text-gold">
            Targeting{' '}
            {armedAbilityId.startsWith('v3:')
              ? ABILITIES_V3[armedAbilityId.slice(3)]?.name ?? armedAbilityId.slice(3)
              : ABILITIES_TABLE[armedAbilityId]?.name ?? armedAbilityId}{' '}
            — tap tile
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {known.map((ability, idx) => {
          const isArmed = armedAbilityId === ability.id;
          return (
            <button
              key={ability.id}
              type="button"
              onClick={() => {
                if (ability.range === 0) {
                  onArmAbility(null);
                  onAction({
                    type: 'USE_ABILITY',
                    abilityId: ability.id,
                    targetWx: player.wx,
                    targetWy: player.wy,
                  });
                } else {
                  onArmAbility(isArmed ? null : ability.id);
                }
              }}
              className={`rounded border px-2.5 py-1.5 text-xs transition ${
                isArmed
                  ? 'border-gold bg-gold/20 text-gold'
                  : 'border-ink-border bg-obsidian text-parchment hover:border-jade/60'
              }`}
            >
              <span className="mr-1 font-mono text-[10px] text-parchment-muted">[{idx + 1}]</span>
              {ability.name}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onAction({ type: 'FORAGE_TILE' })}
          className="rounded border border-jade/40 bg-obsidian px-2.5 py-1.5 text-xs text-jade hover:border-jade"
        >
          Forage
        </button>

        <button
          type="button"
          onClick={() => onAction({ type: 'OBSERVE_TILE' })}
          className="rounded border border-jade/30 bg-obsidian px-2.5 py-1.5 text-xs text-parchment hover:border-jade"
        >
          Observe
        </button>

        {(() => {
          const nextRealm = REALMS_V2[world.cultivator.realmIndex + 1];
          const req = nextRealm ? Math.min(nextRealm.requiredComprehension, world.cultivator.comprehensionCap) : Infinity;
          if (!nextRealm || world.cultivator.comprehension < req) return null;
          return (
            <button
              type="button"
              onClick={() => onAction({ type: 'ATTEMPT_BREAKTHROUGH' })}
              className="rounded border border-gold bg-gold/20 px-2.5 py-1.5 text-xs font-semibold text-gold hover:bg-gold/30"
            >
              Breakthrough
            </button>
          );
        })()}

        <button
          type="button"
          onClick={() => onAction({ type: 'SET_CAMP_HERE' })}
          className="rounded border border-ink-border bg-obsidian px-2.5 py-1.5 text-xs text-parchment-muted hover:text-parchment"
        >
          Set Camp
        </button>

        <button
          type="button"
          onClick={() => {
            onArmAbility(null);
            onAction({ type: 'END_TURN' });
          }}
          className="ml-auto rounded border border-gold/50 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-gold hover:bg-gold/20"
        >
          End Turn
        </button>
      </div>

      <div className="mt-2 flex items-center gap-1 text-[11px] sm:hidden">
        <span className="mr-1 text-parchment-muted">Step:</span>
        {(
          [
            ['←', -1, 0],
            ['↑', 0, -1],
            ['↓', 0, 1],
            ['→', 1, 0],
          ] as const
        ).map(([label, dx, dy]) => (
          <button
            key={label}
            type="button"
            onClick={() => onAction({ type: 'MOVE', dx, dy })}
            className="rounded border border-ink-border bg-obsidian px-2.5 py-1 font-mono text-parchment"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {Object.values(ABILITIES_V3)
          .filter(
            (ab) =>
              world.cultivator.activePaths.includes(ab.pathId) ||
              ab.id === 'meridian_sword_arc' ||
              ab.id === 'crimson_sovereign_fist',
          )
          .slice(0, 6)
          .map((ab) => {
          const armedKey = `v3:${ab.id}`;
          const isArmed = armedAbilityId === armedKey;
          const noSlot =
            (ab.slot === 'action' && !world.turnEconomy.hasAction) ||
            (ab.slot === 'swift' && !world.turnEconomy.hasSwift);
          return (
            <button
              key={ab.id}
              type="button"
              disabled={noSlot}
              onClick={() => {
                if (ab.targeting.shape === 'self') {
                  onArmAbility(null);
                  onAction({
                    type: 'CAST_V3_ABILITY',
                    abilityId: ab.id,
                    targetWx: player.wx,
                    targetWy: player.wy,
                  });
                } else {
                  onArmAbility(isArmed ? null : armedKey);
                }
              }}
              className={`rounded border px-2 py-1 text-[11px] transition ${
                noSlot
                  ? 'cursor-not-allowed border-ink-border/50 bg-obsidian text-parchment-muted/40'
                  : isArmed
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                    : 'border-ink-border bg-obsidian text-parchment-muted hover:border-cyan-400/60 hover:text-parchment'
              }`}
            >
              <span className="mr-1 font-mono text-[10px] text-cyan-300">[v3]</span>
              {ab.name}
            </button>
          );
        })}
      </div>
    </section>
  );
}
