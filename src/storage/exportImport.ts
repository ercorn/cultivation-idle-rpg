import { validateGameState } from '../sim/invariants';
import { migrateState } from '../sim/migrate';
import type { GameState } from '../sim/state';
import { migrateWorldState, serializeWorldState } from '../sim/v2/migrate';
import type { WorldState } from '../sim/v2/state';

const SAVE_PREFIX = 'CIRPG1:';
const WORLD_SAVE_PREFIX = 'CIRPG2:';

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function exportSaveString(state: GameState): string {
  validateGameState(state);
  const json = JSON.stringify(state);
  return `${SAVE_PREFIX}${utf8ToBase64(json)}`;
}

export function importSaveString(encoded: string): GameState {
  const trimmed = encoded.trim();
  if (!trimmed.startsWith(SAVE_PREFIX)) {
    throw new Error('Invalid save format: missing CIRPG1: prefix');
  }
  const payload = trimmed.slice(SAVE_PREFIX.length);
  let json: string;
  try {
    json = base64ToUtf8(payload);
  } catch {
    throw new Error('Invalid save format: corrupted Base64 payload');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Invalid save format: corrupted JSON data');
  }
  return migrateState(parsed);
}

export function exportWorldString(state: WorldState): string {
  const json = JSON.stringify(serializeWorldState(state));
  return `${WORLD_SAVE_PREFIX}${utf8ToBase64(json)}`;
}

export function importWorldString(encoded: string): WorldState {
  const trimmed = encoded.trim();
  if (!trimmed.startsWith(WORLD_SAVE_PREFIX)) {
    throw new Error('Invalid save format: missing CIRPG2: prefix');
  }
  const payload = trimmed.slice(WORLD_SAVE_PREFIX.length);
  let json: string;
  try {
    json = base64ToUtf8(payload);
  } catch {
    throw new Error('Invalid save format: corrupted Base64 payload');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('Invalid save format: corrupted JSON data');
  }
  return migrateWorldState(parsed);
}
