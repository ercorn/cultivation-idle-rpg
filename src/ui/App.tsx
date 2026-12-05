import { useState } from 'react';
import { HeaderStrip } from './components/HeaderStrip';
import { NavShell, type TabId } from './components/NavShell';
import { AlchemyGearTab } from './tabs/AlchemyGearTab';
import { BodyBloodTab } from './tabs/BodyBloodTab';
import { CultivateTab } from './tabs/CultivateTab';
import { DaoLogTab } from './tabs/DaoLogTab';
import { ExploreTab } from './tabs/ExploreTab';
import { useGameEngine } from './useGameEngine';

export function App() {
  const { state, offlineReport, dismissOfflineReport, send, replaceState } = useGameEngine();
  const [activeTab, setActiveTab] = useState<TabId>('cultivate');

  return (
    <div className="flex min-h-screen flex-col bg-obsidian text-parchment">
      <HeaderStrip state={state} />

      {offlineReport && (
        <div className="mx-auto mt-2 flex w-full max-w-6xl items-center justify-between gap-2 px-3">
          <div className="flex w-full items-center justify-between rounded border border-jade/50 bg-ink px-3 py-2 text-xs text-parchment">
            <span>
              While away, your cultivator meditated for{' '}
              <strong className="text-jade">{offlineReport.simulatedSeconds}s</strong>
              {offlineReport.hitLifespan ? ' and reached the end of their lifespan.' : '.'}
            </span>
            <button
              type="button"
              onClick={dismissOfflineReport}
              className="rounded border border-ink-border px-2 py-0.5 text-[11px] text-parchment-muted"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <NavShell activeTab={activeTab} onSelectTab={setActiveTab}>
        {activeTab === 'cultivate' && <CultivateTab state={state} send={send} />}
        {activeTab === 'body' && <BodyBloodTab state={state} send={send} />}
        {activeTab === 'explore' && <ExploreTab state={state} send={send} />}
        {activeTab === 'alchemy' && <AlchemyGearTab state={state} send={send} />}
        {activeTab === 'dao' && (
          <DaoLogTab state={state} send={send} replaceState={replaceState} />
        )}
      </NavShell>
    </div>
  );
}
