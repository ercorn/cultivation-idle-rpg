---
name: lore-corpus-query
description: >-
  Queries the local 11-novel SQLite FTS5 corpus (.lore-local/corpus.sqlite) for
  cultivation abilities, realms, timelines, and exact <slug>:ch<n>:p<m> citations,
  and runs polite MediaWiki recall audits. Use whenever researching lore from the
  downloaded novels, reconciling mechanics into src/sim/data/v2/, or tuning
  tools/lore-ingest/rules/novels/*.json.
---

# Lore Corpus Query & Audit Workflow

Always run commands from `tools/lore-ingest/` with `uv run lore-ingest --db ../../.lore-local/corpus.sqlite`.

## Novel Slugs
`awe` (A Will Eternal), `agm` (Ancient Godly Monarch), `issth` (I Shall Seal the Heavens),
`loar` (Lord of All Realms), `lotm` (Lord of the Mysteries), `ntts` (Nine Transformations),
`pott` (Pursuit of the Truth), `sotr` (Sovereign of the Three Realms), `sr` (Spirit Realm),
`toma` (Throne of Magical Arcana), `wmw` (Warlock of the Magus World).

## Surgical Retrieval (Zero Context Bloat)
1. **Top mined terms by category:**
   `uv run lore-ingest --db ../../.lore-local/corpus.sqlite terms --novel <slug> --category <realm|ability|bloodline_pathway|item_pill|faction|location> --limit 25`
2. **Evidence Dossier (stratified, token-budgeted):**
   `uv run lore-ingest --db ../../.lore-local/corpus.sqlite query term "<Name>" --novel <slug> --context 1 --limit 5 --max-tokens 900`
3. **Inspect exact paragraph window:**
   `uv run lore-ingest --db ../../.lore-local/corpus.sqlite query passage <slug>:ch<n>:p<m> --window 4`
4. **Full-text search (auto-sanitized for `:`, `-`, etc.):**
   `uv run lore-ingest --db ../../.lore-local/corpus.sqlite query fts "<phrase>" --novel <slug> --limit 15`
5. **Progression timeline (sliding window, parallel tracks):**
   `uv run lore-ingest --db ../../.lore-local/corpus.sqlite timeline --novel <slug> --category realm`

## Wiki Recall Audit & Rule Tuning
1. Add/update category overrides or wiki config in `tools/lore-ingest/rules/novels/<slug>.json`.
2. Run polite audit and append recall gaps to `.lore-local/seeds/<slug>.txt`:
   `uv run lore-ingest --db ../../.lore-local/corpus.sqlite wiki-audit --novel <slug> --write-seeds`
3. Re-mine to incorporate new seeds & overrides (preserves `source='manual'` and curated overlays):
   `uv run lore-ingest --db ../../.lore-local/corpus.sqlite mine --novel <slug>`

## Verification & Hygiene
- Always cite `<slug>:ch<n>:p<m>` IDs in reconciliation docs under `docs/notes/reconciliation/`.
- Never copy verbatim novel paragraphs into `src/` or commit anything from `.lore-local/`.
