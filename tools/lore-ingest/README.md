# lore-ingest

Deterministic-first novel lore ingestion, Aho-Corasick concordance, parallel-track timeline builder, and provenance validator for local cultivation/progression EPUB/TXT novels.

All raw novels, SQLite indexes, curated overlays, dossiers, and generated cards live in `.lore-local/` (strictly `.gitignore`d).

## Quickstart

```bash
cd tools/lore-ingest
uv run pytest -v

# Ingest local novels
uv run lore-ingest ingest --file ../../.lore-local/raw-novels/"Throne of Magical Arcana.epub" --slug toma

# Mine terms & build Aho-Corasick concordance
uv run lore-ingest mine --novel toma

# Build sliding-window progression timeline
uv run lore-ingest timeline --novel toma --category realm

# Surgical query & Evidence Dossier
uv run lore-ingest query term "Spirit Sight" --novel toma --limit 8
uv run lore-ingest query passage toma:ch1:p0 --window 4
uv run lore-ingest query fts "Magic Circle" --novel toma

# Status & top terms
uv run lore-ingest status
uv run lore-ingest terms --novel toma --limit 30

# Extraction & strict provenance validation
uv run lore-ingest extract --novel toma --backend export-only --limit 10
uv run lore-ingest extract --novel toma --backend ollama --model qwen2.5:7b --limit 10
uv run lore-ingest extract --novel toma --backend gemini-batch --limit 50
uv run lore-ingest batch-import --jsonl ../../.lore-local/dossiers/batch_output.jsonl
uv run lore-ingest verify --novel toma --report
```

## Notes

- **FTS5 tokenizer (`unicode61`):** Exact Unicode word matching with **no English stemming** (e.g., `cultivating` and `cultivation` are distinct tokens). Use prefix wildcards (`cultivat*`) with `--raw` when needed.
- **Rebuildable corpus:** `corpus.sqlite` is derived from `.lore-local/raw-novels/` + `rules/` + `.lore-local/curated/<slug>.json`. Re-mining preserves manual terms, overrides, and blocklists from the curated overlay.
