import { GONGFA_TABLE } from '../../sim/data/gongfa';
import { ITEMS_TABLE } from '../../sim/data/items';
import { SECRET_REALMS } from '../../sim/data/secretRealms';
import type { GameAction } from '../../sim/dispatch';
import { getAvailableNodeIds } from '../../sim/expedition';
import type { GameState } from '../../sim/state';

interface ExploreTabProps {
  state: GameState;
  send: (action: GameAction) => void;
}

export function ExploreTab({ state, send }: ExploreTabProps) {
  const exp = state.expedition;

  if (!exp) {
    return (
      <div className="space-y-3">
        <h2 className="text-sm font-semibold tracking-wide text-gold uppercase">
          Secret Realms &amp; Wilds
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {Object.values(SECRET_REALMS).map((realm) => {
            const clears = state.clearedRealms[realm.id]?.clears ?? 0;
            const canAfford = state.inventory.spiritStones >= realm.entryStoneCost;
            return (
              <div key={realm.id} className="rounded-lg border border-ink-border bg-ink p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-base font-semibold text-parchment">{realm.name}</div>
                    <div className="text-xs text-jade">
                      Entry: {realm.entryStoneCost} Stones · Clears: {clears}
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-xs text-parchment-muted">{realm.description}</p>
                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={() => send({ type: 'START_EXPEDITION', realmId: realm.id })}
                  className="mt-3 rounded border border-gold/60 bg-gold/15 px-3 py-1.5 text-xs font-semibold text-gold disabled:opacity-40"
                >
                  Enter {realm.name}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (exp.combat) {
    const combat = exp.combat;
    const enemyPct = Math.max(0, (combat.enemy.hp / combat.enemy.maxHp) * 100);
    const pillIds = Object.keys(state.inventory.items).filter((id) => {
      const def = ITEMS_TABLE[id];
      return def?.category === 'pill' && (state.inventory.items[id] ?? 0) > 0;
    });

    return (
      <div className="space-y-4 rounded-lg border border-ink-border bg-ink p-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-crimson uppercase">
              {combat.enemy.isBoss ? 'Realm Guardian Boss' : 'Wild Encounter'} · Turn {combat.turn}
            </div>
            <h2 className="text-lg font-semibold text-parchment">{combat.enemy.name}</h2>
          </div>
          <button
            type="button"
            onClick={() => send({ type: 'RETREAT_EXPEDITION' })}
            className="rounded border border-ink-border px-2.5 py-1 text-xs text-parchment-muted hover:text-parchment"
          >
            Retreat
          </button>
        </div>

        <div className="rounded border border-ink-border bg-obsidian p-3">
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-parchment-muted">Enemy Vitality</span>
            <span className="font-mono text-crimson">
              {combat.enemy.hp} / {combat.enemy.maxHp}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-ink">
            <div className="h-full bg-crimson transition-all" style={{ width: `${enemyPct}%` }} />
          </div>
          <div className="mt-2 text-xs text-parchment-muted">{combat.lastActionSummary}</div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => send({ type: 'COMBAT_ACTION', move: { kind: 'basic' } })}
            className="rounded border border-jade bg-jade/15 px-3 py-2 text-left text-xs font-semibold text-jade"
          >
            Basic Strike (+10 Qi)
          </button>

          {state.inventory.equippedGongfaIds.map((gfId) => {
            const gf = GONGFA_TABLE[gfId];
            if (!gf) return null;
            const cd = combat.cooldowns[gfId] ?? 0;
            const enoughQi = state.cultivator.qi >= gf.skill.qiCost;
            return (
              <button
                key={gfId}
                type="button"
                disabled={cd > 0 || !enoughQi}
                onClick={() =>
                  send({ type: 'COMBAT_ACTION', move: { kind: 'gongfa', gongfaId: gfId } })
                }
                className="rounded border border-gold/60 bg-gold/10 px-3 py-2 text-left text-xs text-gold disabled:opacity-40"
              >
                <div className="font-semibold">{gf.skill.name}</div>
                <div className="text-[11px] text-parchment-muted">
                  Cost: {gf.skill.qiCost} Qi {cd > 0 ? `· Cooldown ${cd}` : ''}
                </div>
              </button>
            );
          })}

          {pillIds.map((pillId) => {
            const def = ITEMS_TABLE[pillId]!;
            return (
              <button
                key={pillId}
                type="button"
                onClick={() =>
                  send({ type: 'COMBAT_ACTION', move: { kind: 'pill', itemId: pillId } })
                }
                className="rounded border border-ink-border bg-obsidian px-3 py-2 text-left text-xs text-parchment"
              >
                Use {def.name} ({state.inventory.items[pillId]})
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const availableIds = getAvailableNodeIds(exp);
  const layers = [0, 1, 2, 3];

  return (
    <div className="space-y-4 rounded-lg border border-ink-border bg-ink p-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-gold">
            {SECRET_REALMS[exp.realmId]?.name ?? exp.realmId}
          </h2>
          <p className="text-xs text-parchment-muted">
            {exp.completed
              ? 'Realm Guardian defeated! Return when ready.'
              : 'Select a reachable node on the path.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => send({ type: exp.completed ? 'CLEAR_EXPEDITION' : 'RETREAT_EXPEDITION' })}
          className="rounded border border-gold/50 px-3 py-1 text-xs font-semibold text-gold"
        >
          {exp.completed ? 'Leave Realm' : 'Retreat'}
        </button>
      </div>

      <div className="space-y-3">
        {layers.map((layer) => {
          const nodes = exp.nodes.filter((n) => n.layer === layer);
          return (
            <div key={layer} className="grid gap-2 sm:grid-cols-2">
              {nodes.map((node) => {
                const reachable = availableIds.includes(node.id);
                const isCurrent = exp.currentNodeId === node.id;
                return (
                  <button
                    key={node.id}
                    type="button"
                    disabled={!reachable}
                    onClick={() => send({ type: 'ADVANCE_NODE', nodeId: node.id })}
                    className={`rounded border p-3 text-left transition ${
                      isCurrent
                        ? 'border-gold bg-gold/15'
                        : reachable
                          ? 'border-jade bg-jade/10 hover:bg-jade/20'
                          : node.visited
                            ? 'border-ink-border bg-obsidian/40 opacity-60'
                            : 'border-ink-border bg-obsidian/70 opacity-50'
                    }`}
                  >
                    <div className="text-[11px] text-parchment-muted">
                      Layer {node.layer + 1} · {node.type}
                    </div>
                    <div className="text-sm font-medium text-parchment">
                      {reachable ? `Step: ${node.label}` : node.label}
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
