import { validateGameState } from '../sim/invariants';
import { migrateState } from '../sim/migrate';
import { createInitialState, type GameState } from '../sim/state';
import { migrateWorldState, serializeWorldState } from '../sim/v2/migrate';
import { createV4InitialWorldState, type WorldState } from '../sim/v2/state';

const DB_NAME = 'cultivation_idle_db';
const DB_VERSION = 1;
const STORE_NAME = 'saves';

export const PRIMARY_SAVE_KEY = 'cultivation_save_primary';
export const STAGING_SAVE_KEY = 'cultivation_save_staging';
export const BACKUP_SAVE_KEY = 'cultivation_save_backup';

export const WORLD_PRIMARY_KEY = 'cultivation_v2_primary';
export const WORLD_STAGING_KEY = 'cultivation_v2_staging';
export const WORLD_BACKUP_KEY = 'cultivation_v2_backup';

function openSaveDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function getKey(db: IDBDatabase, key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error(`Failed reading key ${key}`));
    tx.onerror = () => reject(tx.error ?? new Error(`Transaction error reading key ${key}`));
    tx.onabort = () => reject(tx.error ?? new Error(`Transaction aborted reading key ${key}`));
  });
}

function putKey(db: IDBDatabase, key: string, value: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(`Failed writing key ${key}`));
    tx.onabort = () => reject(tx.error ?? new Error(`Transaction aborted writing key ${key}`));
  });
}

function tryParseAndMigrate(raw: unknown): GameState | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return migrateState(parsed);
  } catch {
    return null;
  }
}

let saveQueue: Promise<void> = Promise.resolve();

async function performTransactionalSave(state: GameState): Promise<void> {
  validateGameState(state);
  const serialized = JSON.stringify(state);
  const db = await openSaveDb();

  try {
    // 1. Write to staging and verify round-trip before touching primary/backup
    await putKey(db, STAGING_SAVE_KEY, serialized);
    const stagedRaw = await getKey(db, STAGING_SAVE_KEY);
    const verified = tryParseAndMigrate(stagedRaw);
    if (!verified) {
      throw new Error('Staging save verification failed');
    }

    // 2. Rotate valid existing primary to backup, then promote staging to primary
    const existingPrimary = await getKey(db, PRIMARY_SAVE_KEY);
    const existingValid = tryParseAndMigrate(existingPrimary);

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (existingValid && typeof existingPrimary === 'string') {
        store.put(existingPrimary, BACKUP_SAVE_KEY);
      }
      store.put(serialized, PRIMARY_SAVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Transactional save promotion failed'));
      tx.onabort = () => reject(tx.error ?? new Error('Transactional save promotion aborted'));
    });
  } finally {
    db.close();
  }
}

export function saveStateTransactional(state: GameState): Promise<void> {
  const run = saveQueue.catch(() => undefined).then(() => performTransactionalSave(state));
  saveQueue = run.catch(() => undefined);
  return run;
}

export async function loadStateTransactional(): Promise<GameState> {
  if (typeof indexedDB === 'undefined') {
    return createInitialState();
  }

  const db = await openSaveDb();
  try {
    const primaryRaw = await getKey(db, PRIMARY_SAVE_KEY);
    const primary = tryParseAndMigrate(primaryRaw);
    if (primary) {
      return primary;
    }

    const backupRaw = await getKey(db, BACKUP_SAVE_KEY);
    const backup = tryParseAndMigrate(backupRaw);
    if (backup) {
      return backup;
    }

    return createInitialState();
  } finally {
    db.close();
  }
}

export async function writeRawSaveKeyForTest(key: string, value: string): Promise<void> {
  const db = await openSaveDb();
  try {
    await putKey(db, key, value);
  } finally {
    db.close();
  }
}

export async function clearSaveDbForTest(): Promise<void> {
  const db = await openSaveDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed clearing save store'));
    });
  } finally {
    db.close();
  }
}

function tryParseAndMigrateWorld(raw: unknown): WorldState | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return migrateWorldState(parsed);
  } catch {
    return null;
  }
}

async function performWorldSave(state: WorldState): Promise<void> {
  const serialized = JSON.stringify(serializeWorldState(state));
  const db = await openSaveDb();
  try {
    await putKey(db, WORLD_STAGING_KEY, serialized);
    const stagedRaw = await getKey(db, WORLD_STAGING_KEY);
    if (!tryParseAndMigrateWorld(stagedRaw)) {
      throw new Error('World staging verification failed');
    }

    const existingPrimary = await getKey(db, WORLD_PRIMARY_KEY);
    const existingValid = tryParseAndMigrateWorld(existingPrimary);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (existingValid && typeof existingPrimary === 'string') {
        store.put(existingPrimary, WORLD_BACKUP_KEY);
      }
      store.put(serialized, WORLD_PRIMARY_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('World save promotion failed'));
      tx.onabort = () => reject(tx.error ?? new Error('World save promotion aborted'));
    });
  } finally {
    db.close();
  }
}

export function saveWorldTransactional(state: WorldState): Promise<void> {
  const run = saveQueue.catch(() => undefined).then(() => performWorldSave(state));
  saveQueue = run.catch(() => undefined);
  return run;
}

export async function loadWorldTransactional(): Promise<WorldState> {
  if (typeof indexedDB === 'undefined') {
    return createV4InitialWorldState(undefined, Date.now());
  }
  const db = await openSaveDb();
  try {
    const primary = tryParseAndMigrateWorld(await getKey(db, WORLD_PRIMARY_KEY));
    if (primary) return primary;
    const backup = tryParseAndMigrateWorld(await getKey(db, WORLD_BACKUP_KEY));
    if (backup) return backup;
    return createV4InitialWorldState(undefined, Date.now());
  } finally {
    db.close();
  }
}
