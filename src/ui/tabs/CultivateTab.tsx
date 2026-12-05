import { useState } from 'react';
import { getBreakthroughComprehensionReq, type GameAction } from '../../sim/dispatch';
import { GONGFA_TABLE } from '../../sim/data/gongfa';
import { REALMS, getRealmDef } from '../../sim/data/realms';
import type { FoundationGrade, GameState, IdleActivity } from '../../sim/state';

interface CultivateTabProps {
  state: GameState;
  send: (action: GameAction) => void;
}

const ACTIVITIES: readonly { id: IdleActivity; label: string; desc: string }[] = [
  { id: 'meditate', label: 'Meditate Qi', desc: 'Draw heaven & earth Qi and calm Instability.' },
  { id: 'study', label: 'Study Laws', desc: 'Gain Comprehension to unlock higher realms safely.' },
  { id: 'temper_body', label: 'Temper Body', desc: 'Train active Undying Codex volume using Stones/Cores.' },
  { id: 'alchemy', label: 'Concoct Pills', desc: 'Refine herbs and cores into elixirs.' },
];

export function CultivateTab({ state, send }: CultivateTabProps) {
  const [selectedFoundation, setSelectedFoundation] = useState<FoundationGrade>('earth');
  const c = state.cultivator;
  const realm = getRealmDef(c.realmIndex);
  const reqComp = getBreakthroughComprehensionReq(state);
  const isAtPhaseApex = c.realmIndex >= REALMS.length - 1 && c.subStage >= realm.subStageCount - 1;
  const isFoundationStep = c.realmIndex === 1 && c.subStage >= realm.subStageCount - 1;
  const hasQi = c.qi >= c.qiCap;
  const hasComp = c.comprehension >= reqComp;
  const pills = state.inventory.items.foundation_pill ?? 0;
  const foundationRequirementsMet =
    !isFoundationStep ||
    selectedFoundation === 'flawed' ||
    selectedFoundation === 'earth' ||
    (selectedFoundation === 'heaven' && pills >= 1 && c.comprehension >= reqComp * 1.25) ||
    (selectedFoundation === 'perfect' && pills >= 2 && c.comprehension >= reqComp * 1.6);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-lg border border-ink-border bg-ink p-4">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-gold uppercase">
          Idle Cultivation Focus
        </h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {ACTIVITIES.map((act) => {
            const active = state.idle.activity === act.id;
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => send({ type: 'SET_ACTIVITY', activity: act.id, targetId: null })}
                className={`rounded border p-3 text-left transition ${
                  active
                    ? 'border-jade bg-jade/10 text-parchment'
                    : 'border-ink-border bg-obsidian/60 text-parchment-muted hover:border-parchment/30'
                }`}
              >
                <div className="text-sm font-medium text-parchment">{act.label}</div>
                <div className="mt-1 text-xs text-parchment-muted">{act.desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-lg border border-ink-border bg-ink p-4">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-gold uppercase">
          Breakthrough & Dao Gate
        </h2>
        {isAtPhaseApex ? (
          <p className="text-sm text-jade">
            You stand at Peak Core Formation — the pinnacle of Phase 1. Continue refining your body and scriptures!
          </p>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1 text-xs text-parchment-muted">
              <div>
                Qi Threshold:{' '}
                <strong className={hasQi ? 'text-jade' : 'text-parchment'}>
                  {Math.floor(c.qi)} / {c.qiCap}
                </strong>
              </div>
              <div>
                Comprehension Required:{' '}
                <strong className={hasComp ? 'text-jade' : 'text-crimson'}>
                  {Math.floor(c.comprehension)} / {reqComp}
                </strong>
              </div>
            </div>

            {isFoundationStep && (
              <div className="rounded border border-ink-border bg-obsidian/70 p-2.5 text-xs">
                <div className="mb-1.5 font-medium text-gold">Condense Foundation Grade</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['flawed', 'earth', 'heaven', 'perfect'] as const).map((grade) => (
                    <button
                      key={grade}
                      type="button"
                      onClick={() => setSelectedFoundation(grade)}
                      className={`rounded border px-2 py-1 capitalize ${
                        selectedFoundation === grade
                          ? 'border-gold bg-gold/15 text-gold'
                          : 'border-ink-border text-parchment-muted'
                      }`}
                    >
                      {grade}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-parchment-muted">
                  Heaven needs 1 Foundation Pill &amp; 1.25x Comprehension; Perfect needs 2 Pills &amp; 1.6x Comprehension.
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!hasQi || !hasComp || !foundationRequirementsMet}
                onClick={() =>
                  send({
                    type: 'ATTEMPT_BREAKTHROUGH',
                    force: false,
                    foundationGrade: isFoundationStep ? selectedFoundation : undefined,
                  })
                }
                className="rounded border border-jade bg-jade/20 px-3 py-1.5 text-xs font-semibold text-jade disabled:cursor-not-allowed disabled:opacity-40"
              >
                Breakthrough
              </button>

              {hasQi && !hasComp && (
                <button
                  type="button"
                  onClick={() =>
                    send({
                      type: 'ATTEMPT_BREAKTHROUGH',
                      force: true,
                      foundationGrade: 'flawed',
                    })
                  }
                  className="rounded border border-crimson bg-crimson/15 px-3 py-1.5 text-xs font-semibold text-crimson"
                >
                  {isFoundationStep
                    ? 'Force Breakthrough (Qi Deviation & Flawed Foundation Risk)'
                    : 'Force Breakthrough (Qi Deviation Risk)'}
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-ink-border bg-ink p-4 lg:col-span-2">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-gold uppercase">
          Cultivation Scriptures (Gongfa — {state.inventory.equippedGongfaIds.length}/3 Equipped)
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.values(GONGFA_TABLE).map((gf) => {
            const known =
              gf.id === 'longevity_qi_art' ||
              state.samsara.unlockedDiscoveries.includes(gf.id);
            const equipped = state.inventory.equippedGongfaIds.includes(gf.id);
            return (
              <div
                key={gf.id}
                className={`rounded border p-3 ${
                  equipped ? 'border-gold/60 bg-obsidian/80' : 'border-ink-border bg-obsidian/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-parchment">{gf.name}</div>
                    <div className="text-[11px] text-parchment-muted">
                      Qi x{gf.qiMultiplier} · Comp x{gf.comprehensionMultiplier} · Skill: {gf.skill.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!known}
                    onClick={() => send({ type: 'EQUIP_GONGFA', gongfaId: gf.id })}
                    className="rounded border border-ink-border px-2 py-1 text-xs text-parchment disabled:opacity-40"
                  >
                    {!known ? 'Undiscovered' : equipped ? 'Unequip' : 'Equip'}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-parchment-muted">{gf.lore}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
