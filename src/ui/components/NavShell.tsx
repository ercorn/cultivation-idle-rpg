import type { ReactNode } from 'react';

export type TabId = 'cultivate' | 'body' | 'explore' | 'alchemy' | 'dao';

const TABS: readonly { id: TabId; label: string; subtitle: string }[] = [
  { id: 'cultivate', label: 'Cultivate', subtitle: 'Qi & Realms' },
  { id: 'body', label: 'Body & Blood', subtitle: 'Undying Codex' },
  { id: 'explore', label: 'Explore', subtitle: 'Secret Realms' },
  { id: 'alchemy', label: 'Alchemy & Gear', subtitle: 'Pills & Bag' },
  { id: 'dao', label: 'Dao & Log', subtitle: 'Samsara & Save' },
];

interface NavShellProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  children: ReactNode;
}

export function NavShell({ activeTab, onSelectTab, children }: NavShellProps) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden w-56 shrink-0 border-r border-ink-border bg-ink/40 p-3 md:flex md:flex-col md:gap-1.5">
        <div className="mb-2 px-2 text-xs font-semibold tracking-wider text-gold uppercase">
          Nine Heavens
        </div>
        {TABS.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`flex flex-col rounded border px-3 py-2 text-left transition ${
                active
                  ? 'border-gold/60 bg-ink text-parchment'
                  : 'border-transparent text-parchment-muted hover:border-ink-border hover:bg-ink/60 hover:text-parchment'
              }`}
            >
              <span className="text-sm font-medium">{tab.label}</span>
              <span className="text-[11px] text-parchment-muted">{tab.subtitle}</span>
            </button>
          );
        })}
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-3 pb-24 md:p-5 md:pb-6">{children}</main>

      {/* Mobile Bottom Nav */}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-ink-border bg-obsidian/95 backdrop-blur md:hidden">
        {TABS.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`px-1 py-2.5 text-center text-[11px] font-medium transition ${
                active ? 'border-t-2 border-gold text-gold' : 'text-parchment-muted'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
