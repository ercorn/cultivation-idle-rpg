import { useCallback, useEffect, useRef, useState } from 'react';
import { stepWorldOffline } from '../sim/v2/offline';
import { createInitialWorldState, type WorldState } from '../sim/v2/state';
import { stepTurn, type PlayerTurnAction } from '../sim/v2/turn';
import { loadWorldTransactional, saveWorldTransactional } from '../storage/indexedDb';

export interface OfflineSummary {
  simulatedHours: number;
  eventsLogged: number;
}

export interface TileCoord {
  wx: number;
  wy: number;
}

export function useWorldEngine() {
  const [world, setWorld] = useState<WorldState>(() =>
    createInitialWorldState(undefined, Date.now()),
  );
  const [ready, setReady] = useState(false);
  const [offlineSummary, setOfflineSummary] = useState<OfflineSummary | null>(null);
  const [selectedTile, setSelectedTile] = useState<TileCoord | null>(null);
  const [armedAbilityId, setArmedAbilityId] = useState<string | null>(null);
  const worldRef = useRef<WorldState>(world);
  worldRef.current = world;

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const loaded = await loadWorldTransactional();
        if (cancelled || worldRef.current.worldTick > 0) return;
        const now = Date.now();
        const elapsedSec = Math.max(0, (now - loaded.lastSavedAtMs) / 1000);
        if (loaded.lastSavedAtMs > 0 && elapsedSec >= 10) {
          const offline = stepWorldOffline(loaded, elapsedSec);
          const updated: WorldState = { ...offline.state, lastSavedAtMs: now };
          worldRef.current = updated;
          setWorld(updated);
          if (offline.simulatedHours > 0) {
            setOfflineSummary({
              simulatedHours: offline.simulatedHours,
              eventsLogged: offline.eventsLogged,
            });
          }
          void saveWorldTransactional(updated).catch(() => {});
        } else {
          worldRef.current = loaded;
          setWorld(loaded);
          void saveWorldTransactional(loaded).catch(() => {});
        }
      } catch {
        // Fallback to initial in-memory world if IndexedDB is unavailable
      } finally {
        if (!cancelled) {
          setReady(true);
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const flushSave = () => {
      const snapshot: WorldState = {
        ...worldRef.current,
        lastSavedAtMs: Date.now(),
      };
      void saveWorldTransactional(snapshot);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushSave();
      }
    };
    window.addEventListener('beforeunload', flushSave);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', flushSave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const dispatchAction = useCallback((action: PlayerTurnAction) => {
    const next = stepTurn(worldRef.current, action);
    const stamped: WorldState = { ...next, lastSavedAtMs: Date.now() };
    worldRef.current = stamped;
    setWorld(stamped);
    void saveWorldTransactional(stamped).catch(() => {});
  }, []);

  const replaceWorld = useCallback((next: WorldState) => {
    const stamped: WorldState = { ...next, lastSavedAtMs: Date.now() };
    setWorld(stamped);
    setSelectedTile(null);
    setArmedAbilityId(null);
    void saveWorldTransactional(stamped);
  }, []);

  const resetWorld = useCallback(() => {
    const fresh = createInitialWorldState(Date.now() >>> 0, Date.now());
    setWorld(fresh);
    setSelectedTile(null);
    setArmedAbilityId(null);
    setOfflineSummary(null);
    void saveWorldTransactional(fresh);
  }, []);

  const dismissOfflineSummary = useCallback(() => {
    setOfflineSummary(null);
  }, []);

  return {
    world,
    ready,
    offlineSummary,
    dismissOfflineSummary,
    dispatchAction,
    replaceWorld,
    resetWorld,
    selectedTile,
    setSelectedTile,
    armedAbilityId,
    setArmedAbilityId,
  };
}
