import { MAX_LOG_ENTRIES, type GameState, type LogEntry } from './state';

export function appendLog(state: GameState, entry: Omit<LogEntry, 'tick'>): GameState {
  const nextEntry: LogEntry = {
    tick: state.tickCount,
    kind: entry.kind,
    message: entry.message,
  };
  const nextLog = [...state.log, nextEntry];
  const trimmed =
    nextLog.length > MAX_LOG_ENTRIES
      ? nextLog.slice(nextLog.length - MAX_LOG_ENTRIES)
      : nextLog;

  return {
    ...state,
    log: trimmed,
  };
}
