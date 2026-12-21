import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { ABILITIES_TABLE } from '../sim/data/v2/abilities';
import { synthAudio } from './audio/synthAudio';
import { GridCanvas } from './canvas/GridCanvas';
import { ActionBar } from './components/ActionBar';
import { Drawers } from './components/Drawers';
import { InspectorPane } from './components/InspectorPane';
import { SettingsModal } from './components/SettingsModal';
import { StatusBar } from './components/StatusBar';
import { useWorldEngine } from './useWorldEngine';

const GridCanvas3D = lazy(() =>
  import('./canvas/GridCanvas3D').then((m) => ({ default: m.GridCanvas3D })),
);

class Board3DErrorBoundary extends Component<
  { onFallback2D: () => void; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center gap-2 rounded border border-ink-border bg-obsidian p-6 text-center text-xs text-parchment-muted">
          <p>Failed to load 3D diorama module.</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onFallback2D();
            }}
            className="rounded border border-gold/50 px-3 py-1 text-gold hover:bg-gold/10"
          >
            Switch back to 2.5D
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const {
    world,
    offlineSummary,
    dismissOfflineSummary,
    dispatchAction,
    replaceWorld,
    resetWorld,
    selectedTile,
    setSelectedTile,
    armedAbilityId,
    setArmedAbilityId,
    inputBufferRef,
    queueMoveTo,
    cancelQueue,
    beatProgress,
    speedMultiplier,
    setSpeedMultiplier,
    lastEvents,
  } = useWorldEngine();
  const [renderMode, setRenderMode] = useState<'2d' | '3d'>('2d');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      switch (event.key) {
        case 'Escape':
          setArmedAbilityId(null);
          cancelQueue();
          break;
        case 'w':
        case 'W':
        case 'ArrowUp':
          event.preventDefault();
          dispatchAction({ type: 'MOVE', dx: 0, dy: -1 });
          break;
        case 's':
        case 'S':
        case 'ArrowDown':
          event.preventDefault();
          dispatchAction({ type: 'MOVE', dx: 0, dy: 1 });
          break;
        case 'a':
        case 'A':
        case 'ArrowLeft':
          event.preventDefault();
          dispatchAction({ type: 'MOVE', dx: -1, dy: 0 });
          break;
        case 'd':
        case 'D':
        case 'ArrowRight':
          event.preventDefault();
          dispatchAction({ type: 'MOVE', dx: 1, dy: 0 });
          break;
        case ' ':
        case '.':
          event.preventDefault();
          setArmedAbilityId(null);
          cancelQueue();
          dispatchAction({ type: 'WAIT' });
          break;
        case 'f':
        case 'F':
          dispatchAction({ type: 'FORAGE_TILE' });
          break;
        case '1':
        case '2':
        case '3':
        case '4': {
          const idx = Number(event.key) - 1;
          const abilityId = world.cultivator.knownAbilities[idx];
          if (abilityId) {
            const def = ABILITIES_TABLE[abilityId];
            if (def && def.range === 0) {
              const p = world.entities.slots[0]!;
              setArmedAbilityId(null);
              dispatchAction({
                type: 'USE_ABILITY',
                abilityId,
                targetWx: p.wx,
                targetWy: p.wy,
              });
            } else {
              setArmedAbilityId((prev) => (prev === abilityId ? null : abilityId));
            }
          }
          break;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cancelQueue, dispatchAction, setArmedAbilityId, world.cultivator.knownAbilities, world.entities.slots]);

  return (
    <div
      className="flex min-h-screen flex-col bg-obsidian text-parchment"
      onPointerDownCapture={() => synthAudio.unlock()}
    >
      <StatusBar world={world} onOpenSettings={() => setShowSettings(true)} />

      {offlineSummary && (
        <div className="mx-auto mt-2 w-full max-w-6xl px-3">
          <div className="flex items-center justify-between rounded border border-jade/50 bg-ink px-3 py-2 text-xs">
            <span>
              While away, <strong className="text-jade">{offlineSummary.simulatedHours}h</strong>{' '}
              passed in the world ({offlineSummary.eventsLogged} Chronicle updates).
            </span>
            <button
              type="button"
              onClick={dismissOfflineSummary}
              className="rounded border border-ink-border px-2 py-0.5 text-[11px] text-parchment-muted"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-end gap-1 text-[11px]">
            <span className="mr-1 text-parchment-muted">Board View:</span>
            <button
              type="button"
              onClick={() => setRenderMode('2d')}
              className={`rounded border px-2 py-0.5 ${
                renderMode === '2d'
                  ? 'border-gold bg-gold/15 text-gold'
                  : 'border-ink-border bg-ink text-parchment-muted hover:text-parchment'
              }`}
            >
              2.5D
            </button>
            <button
              type="button"
              onClick={() => setRenderMode('3d')}
              className={`rounded border px-2 py-0.5 ${
                renderMode === '3d'
                  ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                  : 'border-ink-border bg-ink text-parchment-muted hover:text-parchment'
              }`}
            >
              3D
            </button>
          </div>
          {renderMode === '3d' ? (
            <Board3DErrorBoundary onFallback2D={() => setRenderMode('2d')}>
              <Suspense
                fallback={
                  <div className="flex h-64 items-center justify-center rounded border border-ink-border bg-obsidian text-xs text-parchment-muted">
                    Loading 3D diorama...
                  </div>
                }
              >
                <GridCanvas3D
                  world={world}
                  selectedTile={selectedTile}
                  armedAbilityId={armedAbilityId}
                  onSelectTile={setSelectedTile}
                  onClearArmedAbility={() => setArmedAbilityId(null)}
                  onAction={dispatchAction}
                  onFallback2D={() => setRenderMode('2d')}
                  beatProgress={beatProgress}
                  reducedMotion={reducedMotion}
                  moveQueue={inputBufferRef.current.moveQueue}
                  onQueueMoveTo={queueMoveTo}
                />
              </Suspense>
            </Board3DErrorBoundary>
          ) : (
            <GridCanvas
              world={world}
              selectedTile={selectedTile}
              armedAbilityId={armedAbilityId}
              onSelectTile={setSelectedTile}
              onClearArmedAbility={() => setArmedAbilityId(null)}
              onAction={dispatchAction}
              beatProgress={beatProgress}
              moveQueue={inputBufferRef.current.moveQueue}
              lastEvents={lastEvents}
              reducedMotion={reducedMotion}
              onQueueMoveTo={queueMoveTo}
            />
          )}
          <ActionBar
            world={world}
            armedAbilityId={armedAbilityId}
            onArmAbility={setArmedAbilityId}
            onAction={dispatchAction}
            speedMultiplier={speedMultiplier}
            onChangeSpeed={setSpeedMultiplier}
            onStopWait={() => {
              cancelQueue();
              dispatchAction({ type: 'WAIT' });
            }}
          />
        </div>

        <div className="flex flex-col gap-2">
          <InspectorPane world={world} selectedTile={selectedTile} onAction={dispatchAction} />
          <Drawers
            world={world}
            onAction={dispatchAction}
            onReplaceWorld={replaceWorld}
            onResetWorld={resetWorld}
          />
        </div>
      </main>

      {showSettings && (
        <SettingsModal
          world={world}
          reducedMotion={reducedMotion}
          speedMultiplier={speedMultiplier}
          onToggleReducedMotion={setReducedMotion}
          onChangeSpeed={setSpeedMultiplier}
          onReplaceWorld={replaceWorld}
          onResetWorld={resetWorld}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
