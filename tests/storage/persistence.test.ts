import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { createInitialState } from '../../src/sim/state';
import { dispatch } from '../../src/sim/dispatch';
import { migrateState } from '../../src/sim/migrate';
import {
  PRIMARY_SAVE_KEY,
  BACKUP_SAVE_KEY,
  saveStateTransactional,
  loadStateTransactional,
  writeRawSaveKeyForTest,
  clearSaveDbForTest,
} from '../../src/storage/indexedDb';
import { exportSaveString, importSaveString } from '../../src/storage/exportImport';

describe('Persistence, migration, and export/import', () => {
  beforeEach(async () => {
    await clearSaveDbForTest();
  });

  it('saves transactionally and rotates prior primary to backup', async () => {
    const s1 = createInitialState(111);
    await saveStateTransactional(s1);
    const loaded1 = await loadStateTransactional();
    expect(loaded1.rngState).toBe(s1.rngState);

    const s2 = {
      ...s1,
      cultivator: { ...s1.cultivator, qi: 55 },
      tickCount: 42,
    };
    await saveStateTransactional(s2);
    const loaded2 = await loadStateTransactional();
    expect(loaded2.cultivator.qi).toBe(55);
    expect(loaded2.tickCount).toBe(42);
  });

  it('Review Focus: falls back to backup when primary save is corrupted', async () => {
    const valid = {
      ...createInitialState(222),
      cultivator: { ...createInitialState(222).cultivator, qi: 77 },
    };
    await saveStateTransactional(valid);

    const newer = {
      ...valid,
      cultivator: { ...valid.cultivator, qi: 88 },
    };
    await saveStateTransactional(newer);

    // Corrupt primary key with invalid JSON and verify fallback to backup (qi: 77)
    await writeRawSaveKeyForTest(PRIMARY_SAVE_KEY, '{corrupted json!!');
    const recovered = await loadStateTransactional();
    expect(recovered.cultivator.qi).toBe(77);

    // Corrupt both -> clean fresh state
    await writeRawSaveKeyForTest(BACKUP_SAVE_KEY, '{"version": 999}');
    const fresh = await loadStateTransactional();
    expect(fresh.version).toBe(1);
    expect(fresh.cultivator.qi).toBe(0);
  });

  it('round-trips exact GameState via exportSaveString / importSaveString and rejects invalid strings', () => {
    let state = createInitialState(333);
    state = dispatch(state, { type: 'START_EXPEDITION', realmId: 'whispering_mist_valley' });
    const encoded = exportSaveString(state);
    expect(encoded.startsWith('CIRPG1:')).toBe(true);

    const decoded = importSaveString(encoded);
    expect(decoded).toEqual(state);

    expect(() => importSaveString('INVALID_PREFIX:abc')).toThrow();
    expect(() => importSaveString('CIRPG1:not-valid-base64!!!')).toThrow();
  });

  it('rejects non-objects and unrecognized future versions in migrateState', () => {
    expect(() => migrateState(null)).toThrow();
    expect(() => migrateState('hello')).toThrow();
    expect(() => migrateState({ version: 999 })).toThrow();

    const valid = createInitialState(444);
    expect(migrateState(valid)).toEqual(valid);
  });

  it('Review Focus: falls back to backup when primary has partial schema corruption (bad realmIndex, foundationGrade, log, or expedition)', async () => {
    const backup = {
      ...createInitialState(500),
      cultivator: { ...createInitialState(500).cultivator, qi: 66 },
    };
    await saveStateTransactional(backup);

    const primary = {
      ...backup,
      cultivator: { ...backup.cultivator, qi: 99 },
    };
    await saveStateTransactional(primary);

    const corruptPayloads = [
      JSON.stringify({ ...primary, cultivator: { ...primary.cultivator, realmIndex: 5 } }),
      JSON.stringify({ ...primary, cultivator: { ...primary.cultivator, foundationGrade: 'bogus' } }),
      JSON.stringify({ ...primary, log: 'not-an-array' }),
      JSON.stringify({
        ...primary,
        expedition: { realmId: 'nonexistent', nodes: [], currentNodeId: null, combat: null, completed: false },
      }),
    ];

    for (const payload of corruptPayloads) {
      await writeRawSaveKeyForTest(PRIMARY_SAVE_KEY, payload);
      const recovered = await loadStateTransactional();
      expect(recovered.cultivator.qi).toBe(66);
    }
  });

  it('serializes concurrent saveStateTransactional calls without racing staging', async () => {
    const s1 = {
      ...createInitialState(1),
      cultivator: { ...createInitialState(1).cultivator, qi: 11 },
    };
    const s2 = {
      ...createInitialState(1),
      cultivator: { ...createInitialState(1).cultivator, qi: 22 },
    };
    await Promise.all([saveStateTransactional(s1), saveStateTransactional(s2)]);
    const loaded = await loadStateTransactional();
    expect(loaded.cultivator.qi).toBe(22);
  });
});
