import { validateGameState } from './invariants';
import { CURRENT_STATE_VERSION, createInitialState, type GameState } from './state';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function migrateState(raw: unknown): GameState {
  if (!isPlainRecord(raw)) {
    throw new Error('Save data must be a plain object');
  }

  const version = raw.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new Error(`Invalid save version: ${String(version)}`);
  }
  if (version > CURRENT_STATE_VERSION) {
    throw new Error(`Unsupported future save version ${version} (current: ${CURRENT_STATE_VERSION})`);
  }

  if (
    !isPlainRecord(raw.cultivator) ||
    !isPlainRecord(raw.body) ||
    !isPlainRecord(raw.idle) ||
    !isPlainRecord(raw.inventory) ||
    !isPlainRecord(raw.samsara)
  ) {
    throw new Error('Save data is missing required state sections');
  }

  const base = createInitialState();
  const candidate: GameState = {
    ...base,
    ...(raw as Partial<GameState>),
    cultivator: {
      ...base.cultivator,
      ...(raw.cultivator as Partial<GameState['cultivator']>),
    },
    body: {
      ...base.body,
      ...(raw.body as Partial<GameState['body']>),
    },
    idle: {
      ...base.idle,
      ...(raw.idle as Partial<GameState['idle']>),
    },
    inventory: {
      ...base.inventory,
      ...(raw.inventory as Partial<GameState['inventory']>),
    },
    samsara: {
      ...base.samsara,
      ...(raw.samsara as Partial<GameState['samsara']>),
    },
    version: CURRENT_STATE_VERSION,
  };

  validateGameState(candidate);
  return candidate;
}
