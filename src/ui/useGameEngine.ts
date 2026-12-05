import { useCallback, useEffect, useRef, useState } from 'react';
import { dispatch, type GameAction } from '../sim/dispatch';
import { createInitialState, type GameState } from '../sim/state';
import { catchUpOffline, tick } from '../sim/tick';
import { loadStateTransactional, saveStateTransactional } from '../storage/indexedDb';

export interface OfflineReport {
  simulatedSeconds: number;
  hitLifespan: boolean;
}

export function useGameEngine() {
  const [state, setState] = useState<GameState>(() => createInitialState());
  const [loaded, setLoaded] = useState(false);
  const [offlineReport, setOfflineReport] = useState<OfflineReport | null>(null);
  const stateRef = useRef<GameState>(state);

  const commitState = useCallback((updater: (prev: GameState) => GameState) => {
    setState((prev) => {
      const next = updater(prev);
      stateRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loadedState = await loadStateTransactional();
        if (cancelled) return;

        const now = Date.now();
        let finalState = loadedState;
        if (loadedState.lastSavedAtMs > 0 && now > loadedState.lastSavedAtMs) {
          const elapsedSec = Math.floor((now - loadedState.lastSavedAtMs) / 1000);
          if (elapsedSec >= 5) {
            const res = catchUpOffline(loadedState, elapsedSec);
            finalState = res.state;
            if (res.simulatedSeconds > 0 || res.hitLifespan) {
              setOfflineReport({
                simulatedSeconds: res.simulatedSeconds,
                hitLifespan: res.hitLifespan,
              });
            }
          }
        }

        finalState = { ...finalState, lastSavedAtMs: now };
        stateRef.current = finalState;
        setState(finalState);
      } catch {
        if (cancelled) return;
        const fallback = { ...createInitialState(), lastSavedAtMs: Date.now() };
        stateRef.current = fallback;
        setState(fallback);
      } finally {
        if (!cancelled) {
          setLoaded(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const interval = window.setInterval(() => {
      commitState((prev) => tick(prev, 1));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [loaded, commitState]);

  useEffect(() => {
    if (!loaded) return;
    const persist = () => {
      const snapshot: GameState = {
        ...stateRef.current,
        lastSavedAtMs: Date.now(),
      };
      stateRef.current = snapshot;
      void saveStateTransactional(snapshot).catch(() => undefined);
    };

    const saveTimer = window.setInterval(persist, 10000);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        persist();
      }
    };
    const onPageHide = () => persist();

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearInterval(saveTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [loaded]);

  const send = useCallback(
    (action: GameAction) => {
      commitState((prev) => dispatch(prev, action));
    },
    [commitState],
  );

  const replaceState = useCallback(
    (next: GameState) => {
      const stamped = { ...next, lastSavedAtMs: Date.now() };
      stateRef.current = stamped;
      setState(stamped);
      void saveStateTransactional(stamped).catch(() => undefined);
    },
    [],
  );

  const dismissOfflineReport = useCallback(() => setOfflineReport(null), []);

  return {
    state,
    loaded,
    offlineReport,
    dismissOfflineReport,
    send,
    replaceState,
  };
}
