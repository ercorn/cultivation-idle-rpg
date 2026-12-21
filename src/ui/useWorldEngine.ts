import { useCallback, useEffect, useRef, useState } from 'react';
import { stepWorldOffline } from '../sim/v2/offline';
import { createV4InitialWorldState, type WorldState } from '../sim/v2/state';
import { stepTurn, type PlayerTurnAction } from '../sim/v2/turn';
import {
  computeBfsPath,
  createEmptyInputBuffer,
  stepLiveBeat,
  type InputBufferState,
  type LiveBeatEvent,
  type ZeroTickCommand,
} from '../sim/v3/liveTick';
import { loadWorldTransactional, saveWorldTransactional } from '../storage/indexedDb';
import { synthAudio, type FeedbackTier } from './audio/synthAudio';

export interface OfflineSummary {
  simulatedHours: number;
  eventsLogged: number;
}

export interface TileCoord {
  wx: number;
  wy: number;
}

export type SpeedMultiplier = 0.5 | 1 | 2;

const BASE_TICK_MS = 1000;
const MAX_FRAME_DT_SEC = 0.25;
const SAVE_THROTTLE_MS = 20_000;

function eventToFeedbackTier(event: LiveBeatEvent): FeedbackTier | null {
  switch (event.kind) {
    case 'step':
      return 'ambient';
    case 'hit':
      return 'combat';
    case 'crit':
    case 'grave_injury':
      return 'heavy';
    case 'blocked':
    case 'threat_stop':
    case 'eat':
    case 'interact_ready':
      return 'minor';
    case 'discovery':
      return 'discovery';
    case 'reincarnate':
      return 'breakthrough';
  }
}

export function useWorldEngine() {
  const [world, setWorld] = useState<WorldState>(() =>
    createV4InitialWorldState(undefined, Date.now()),
  );
  const [ready, setReady] = useState(false);
  const [offlineSummary, setOfflineSummary] = useState<OfflineSummary | null>(null);
  const [selectedTile, setSelectedTile] = useState<TileCoord | null>(null);
  const [armedAbilityId, setArmedAbilityId] = useState<string | null>(null);
  const [speedMultiplier, setSpeedMultiplier] = useState<SpeedMultiplier>(1);
  const [lastEvents, setLastEvents] = useState<LiveBeatEvent[]>([]);
  const [moveQueue, setMoveQueue] = useState<Array<{ wx: number; wy: number }>>([]);

  const worldRef = useRef<WorldState>(world);
  worldRef.current = world;
  const beatProgressRef = useRef(0);
  const inputBufferRef = useRef<InputBufferState>(createEmptyInputBuffer());
  const dirtySaveRef = useRef(false);
  const lastFlushMsRef = useRef(0);
  const speedMultiplierRef = useRef<SpeedMultiplier>(speedMultiplier);
  speedMultiplierRef.current = speedMultiplier;

  const flushSaveNow = useCallback((stateOverride?: WorldState) => {
    const now = Date.now();
    const snapshot: WorldState = {
      ...(stateOverride ?? worldRef.current),
      lastSavedAtMs: now,
    };
    worldRef.current = snapshot;
    dirtySaveRef.current = false;
    lastFlushMsRef.current = now;
    void saveWorldTransactional(snapshot).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const loaded = await loadWorldTransactional();
        if (cancelled) return;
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
          lastFlushMsRef.current = now;
          dirtySaveRef.current = false;
          void saveWorldTransactional(updated).catch(() => {});
        } else {
          worldRef.current = loaded;
          setWorld(loaded);
          lastFlushMsRef.current = now;
          dirtySaveRef.current = false;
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
    const onFlush = () => {
      if (!ready || !dirtySaveRef.current) return;
      flushSaveNow();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        onFlush();
      }
    };
    window.addEventListener('beforeunload', onFlush);
    window.addEventListener('pagehide', onFlush);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', onFlush);
      window.removeEventListener('pagehide', onFlush);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [flushSaveNow, ready]);

  // Fixed-step live beat loop strictly gated on ready === true
  useEffect(() => {
    if (!ready) return;

    let rafId = 0;
    let lastTimeMs = performance.now();
    let accumulatorSec = 0;

    const tick = (nowMs: number) => {
      const dtSec = Math.min(MAX_FRAME_DT_SEC, Math.max(0, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;
      accumulatorSec += dtSec;

      const tickSec = (BASE_TICK_MS / speedMultiplierRef.current) / 1000;
      let stepped = false;
      let latestWorld = worldRef.current;
      let latestEvents: LiveBeatEvent[] = [];

      while (accumulatorSec >= tickSec) {
        accumulatorSec -= tickSec;
        const result = stepLiveBeat(latestWorld, inputBufferRef.current);
        latestWorld = result.world;
        inputBufferRef.current = result.nextBuffer;
        latestEvents = result.events;
        stepped = true;

        for (const ev of result.events) {
          const tier = eventToFeedbackTier(ev);
          if (tier) {
            synthAudio.playTier(tier);
          }
        }
      }

      if (stepped) {
        worldRef.current = latestWorld;
        dirtySaveRef.current = true;
        setWorld(latestWorld);
        setLastEvents(latestEvents);
        setMoveQueue(inputBufferRef.current.moveQueue);

        const wallNow = Date.now();
        if (wallNow - lastFlushMsRef.current >= SAVE_THROTTLE_MS) {
          flushSaveNow(latestWorld);
        }
      }

      beatProgressRef.current = Math.min(1, Math.max(0, accumulatorSec / tickSec));
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [flushSaveNow, ready]);

  const queueMoveTo = useCallback((wx: number, wy: number) => {
    const player = worldRef.current.entities.slots[0];
    if (!player) return;
    const path = computeBfsPath(worldRef.current, player.wx, player.wy, wx, wy);
    inputBufferRef.current = {
      ...inputBufferRef.current,
      moveQueue: path,
      cancelRequested: false,
      lastBufferedAt: Date.now(),
    };
    setMoveQueue(path);
  }, []);

  const bufferAction = useCallback((action: PlayerTurnAction) => {
    inputBufferRef.current = {
      ...inputBufferRef.current,
      nextAction: action,
      cancelRequested: false,
      lastBufferedAt: Date.now(),
    };
  }, []);

  const bufferZeroTick = useCallback((cmd: ZeroTickCommand) => {
    inputBufferRef.current = {
      ...inputBufferRef.current,
      zeroTickToggles: [...inputBufferRef.current.zeroTickToggles, cmd],
      lastBufferedAt: Date.now(),
    };
  }, []);

  const cancelQueue = useCallback(() => {
    inputBufferRef.current = {
      ...inputBufferRef.current,
      moveQueue: [],
      nextAction: null,
      armedSlot: null,
      cancelRequested: true,
      lastBufferedAt: Date.now(),
    };
    setMoveQueue([]);
  }, []);

  const dispatchAction = useCallback(
    (action: PlayerTurnAction) => {
      synthAudio.unlock();
      const next = stepTurn(worldRef.current, action);
      const stamped: WorldState = { ...next, lastSavedAtMs: Date.now() };
      worldRef.current = stamped;
      setWorld(stamped);
      if (action.type === 'ATTEMPT_BREAKTHROUGH') {
        flushSaveNow(stamped);
      } else {
        dirtySaveRef.current = true;
        const wallNow = Date.now();
        if (wallNow - lastFlushMsRef.current >= SAVE_THROTTLE_MS) {
          flushSaveNow(stamped);
        }
      }
    },
    [flushSaveNow],
  );

  const replaceWorld = useCallback(
    (next: WorldState) => {
      inputBufferRef.current = createEmptyInputBuffer();
      setSelectedTile(null);
      setArmedAbilityId(null);
      setLastEvents([]);
      setWorld(next);
      flushSaveNow(next);
    },
    [flushSaveNow],
  );

  const resetWorld = useCallback(() => {
    const fresh = createV4InitialWorldState(Date.now() >>> 0, Date.now());
    inputBufferRef.current = createEmptyInputBuffer();
    setSelectedTile(null);
    setArmedAbilityId(null);
    setOfflineSummary(null);
    setLastEvents([]);
    setMoveQueue([]);
    setWorld(fresh);
    flushSaveNow(fresh);
  }, [flushSaveNow]);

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
    inputBufferRef,
    queueMoveTo,
    bufferAction,
    bufferZeroTick,
    cancelQueue,
    beatProgressRef,
    moveQueue,
    speedMultiplier,
    setSpeedMultiplier,
    lastEvents,
  };
}
