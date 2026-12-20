# Deterministic-First Novel Lore Ingestion Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the local Python + SQLite FTS5 `tools/lore-ingest/` pipeline that deterministically ingests EPUB/TXT novels, mines and indexes cultivation terms/abilities/realms with exact paragraph provenance, segments timelines, serves surgical Evidence Dossiers, and validates LLM-synthesized Lore Cards against exact book citations.

**Architecture:** A 4-stage funnel (`ingest` → `mine` → `timeline` → `query`/`extract`/`verify`) isolated inside `tools/lore-ingest/` via `uv` and Python 3.12. All raw novels, SQLite indexes, dossiers, and cards live in `.lore-local/` (strictly `.gitignore`d). Extensible classification and `context_role` tagging rules live in JSON rule packs (`rules/base_rules.json` + optional `rules/novels/<slug>.json`).

**Tech Stack:** Python 3.12, `uv`, SQLite 3 (FTS5 `unicode61`), `ebooklib`, `beautifulsoup4`, `pyahocorasick`, `pytest`.

**Spec:** [docs/superpowers/specs/2026-12-19-lore-ingestion-pipeline-design.md](../specs/2026-12-19-lore-ingestion-pipeline-design.md)

## Global Constraints

- `.lore-local/` is strictly `.gitignore`d; zero copyrighted text in git or tests (all unit/integration tests use synthetic mini-EPUB/TXT fixtures).
- Python 3.12+ isolated via `uv` inside `tools/lore-ingest/` (`uv run pytest`).
- Immutable citation IDs: `<novel_slug>:ch<chapter_num>:p<para_idx>` (1-indexed `chapter_num`, 0-indexed `para_idx`).
- Extensible JSON rule packs (`rules/base_rules.json` + optional `rules/novels/<slug>.json`); no hardcoded SQL enums for categories or context roles.
- Stages 1–3 (`ingest`, `mine`, `timeline`) plus `query` and `verify` are 100% deterministic with zero LLM calls.

## Review Focus

1. Idempotent re-ingest (`source_sha256` skip) and clean replacement on modified source file without leaving stale `paragraphs_fts` rows (pinned in Task 2).
2. Noisy EPUB HTML (`<script>`, `<style>`, empty spine items, HTML entities, `<br>` blocks) produces clean paragraphs without crashing (pinned in Task 2).
3. Sentence-initial capitalized common words (`The`, `When`, `After`) are filtered out from mined terms unless they appear mid-sentence or match a strong domain rule (pinned in Task 3).
4. Overlapping Aho-Corasick matches and alias folding preserve accurate `total_mentions` and `roles_json` tags without duplicate inflation (pinned in Task 3).
5. `verify.py` catches both nonexistent `citation_id`s and existing `citation_id`s from unrelated paragraphs (hallucinated citations), flagging `needs_review: true` (pinned in Task 4).

---

### Task 1: Project Scaffold, `.gitignore`, SQLite + FTS5 Schema & Rule Pack Loader

**Files:**
- Modify: `.gitignore` (append `.lore-local/`)
- Create: `tools/lore-ingest/pyproject.toml`
- Create: `tools/lore-ingest/README.md`
- Create: `tools/lore-ingest/rules/base_rules.json`
- Create: `tools/lore-ingest/lore_ingest/__init__.py`
- Create: `tools/lore-ingest/lore_ingest/db.py`
- Create: `tools/lore-ingest/lore_ingest/rules.py`
- Test: `tools/lore-ingest/tests/test_db_rules.py`

**Interfaces:**
- Consumes: none
- Produces:
  - `init_db(db_path: Path) -> sqlite3.Connection` (enables `PRAGMA foreign_keys = ON`, creates `novels`, `chapters`, `paragraphs`, `paragraphs_fts`, `terms`, `occurrences`, `extraction_jobs`, and indexes)
  - `RulePack` dataclass (`categories: dict[str, CategoryRule]`, `context_roles: dict[str, list[str]]`, `stop_words: set[str]`, `min_chapters: int`)
  - `load_rules(rules_dir: Path, novel_slug: str | None = None) -> RulePack` (loads `base_rules.json` and merges optional `novels/<novel_slug>.json`)

- [ ] **Step 1: Write the failing test in `tools/lore-ingest/tests/test_db_rules.py`**

```python
import json
from pathlib import Path
from lore_ingest.db import init_db
from lore_ingest.rules import load_rules

def test_init_db_creates_schema_and_fts(tmp_path: Path):
    conn = init_db(tmp_path / "corpus.sqlite")
    tables = {
        row[0]
        for row in conn.execute(
            "SELECT name FROM sqlite_master WHERE type IN ('table', 'view')"
        ).fetchall()
    }
    for expected in {
        "novels", "chapters", "paragraphs", "paragraphs_fts",
        "terms", "occurrences", "extraction_jobs",
    }:
        assert expected in tables
    assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1

def test_load_rules_merges_per_novel_override(tmp_path: Path):
    rules_dir = tmp_path / "rules"
    (rules_dir / "novels").mkdir(parents=True)
    (rules_dir / "base_rules.json").write_text(json.dumps({
        "min_chapters": 2,
        "stop_words": ["The", "After"],
        "categories": {
            "ability": {"suffixes": ["Palm", "Hex"], "hearst_patterns": []},
            "realm": {"suffixes": ["Realm", "Stage"], "hearst_patterns": []},
        },
        "context_roles": {
            "intro": ["known as"],
            "combat": ["unleashed"],
        },
    }))
    (rules_dir / "novels" / "lotm.json").write_text(json.dumps({
        "categories": {
            "bloodline_pathway": {"suffixes": ["Pathway", "Sequence"], "hearst_patterns": []},
        },
        "context_roles": {
            "acting_method": ["digest", "acting"],
        },
    }))
    pack = load_rules(rules_dir, novel_slug="lotm")
    assert "ability" in pack.categories
    assert "bloodline_pathway" in pack.categories
    assert "acting_method" in pack.context_roles
    assert "The" in pack.stop_words
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tools/lore-ingest && uv run pytest tests/test_db_rules.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'lore_ingest'`).

- [ ] **Step 3: Create scaffold, `.gitignore` entry, `base_rules.json`, `db.py`, and `rules.py`**

Add `.lore-local/` to `.gitignore`. Create `pyproject.toml` (dependencies: `ebooklib`, `beautifulsoup4`, `pyahocorasick`; dev: `pytest`), `README.md` (CLI quickstart), `rules/base_rules.json` (with `ability`, `realm`, `item_pill`, `bloodline_pathway`, `faction`, `location`, `character` categories and `intro`, `combat`, `breakthrough`, `cost_limit` context roles), `lore_ingest/__init__.py`, `lore_ingest/db.py` (exact SQLite schema + indexes from Spec §3), and `lore_ingest/rules.py` (deep-merge `base_rules.json` + optional `novels/<slug>.json`).

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tools/lore-ingest && uv run pytest tests/test_db_rules.py -v`
Expected: PASS (2/2).

- [ ] **Step 5: Commit**

```bash
git add .gitignore tools/lore-ingest/
git commit -m "feat(lore-ingest): scaffold SQLite FTS5 schema and extensible rule pack loader"
```

---

### Task 2: Stage 1 — Deterministic EPUB/TXT Ingestion (`ingest.py`)

**Files:**
- Create: `tools/lore-ingest/lore_ingest/ingest.py`
- Test: `tools/lore-ingest/tests/test_ingest.py`

**Interfaces:**
- Consumes: `init_db` from `lore_ingest.db`
- Produces:
  - `IngestResult` dataclass (`novel_slug: str`, `skipped: bool`, `chapter_count: int`, `paragraph_count: int`, `word_count: int`)
  - `ingest_file(conn: sqlite3.Connection, file_path: Path, slug: str, title: str | None = None, author: str = "") -> IngestResult`
  - `search_fts(conn: sqlite3.Connection, query: str, novel_slug: str | None = None, limit: int = 20) -> list[dict]` (returns dicts with `citation_id`, `novel_slug`, `chapter_num`, `para_idx`, `text`)

- [ ] **Step 1: Write the failing tests in `tools/lore-ingest/tests/test_ingest.py`**

Tests using synthetic fixtures in `tmp_path`:
1. `test_ingest_txt_and_fts_search`: ingests a multi-chapter `.txt` file (`Chapter 1: Awakening\n...\nChapter 2: Fire\n...`), verifies `citation_id` format `<slug>:ch1:p0`, and queries `search_fts` returning the exact paragraph.
2. `test_ingest_is_idempotent_and_replaces_on_change` *(Review Focus #1)*: re-ingesting the unchanged file returns `skipped=True` without duplicating rows; modifying the file and re-ingesting replaces chapters/paragraphs and leaves zero stale hits in `paragraphs_fts`.
3. `test_ingest_noisy_epub_html_strips_scripts_and_empty_items` *(Review Focus #2)*: constructs a minimal synthetic `.epub` via `ebooklib` containing `<script>`, `<style>`, HTML entities (`&amp;`, `&mdash;`), `<br/>` breaks, and an empty spine document; asserts clean extracted paragraphs with no script/style text and no crashes.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tools/lore-ingest && uv run pytest tests/test_ingest.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'lore_ingest.ingest'`).

- [ ] **Step 3: Implement `ingest_file` and `search_fts` in `tools/lore-ingest/lore_ingest/ingest.py`**

Compute SHA-256 of `file_path`. If `novels.slug` matches with the same `source_sha256`, return `IngestResult(..., skipped=True)`. If SHA differs, delete the existing novel row inside a transaction (cascading `chapters`, `paragraphs`, `terms`, `occurrences`) and remove stale `paragraphs_fts` entries (or rebuild `paragraphs_fts` via `INSERT INTO paragraphs_fts(paragraphs_fts) VALUES('rebuild')`). Parse `.epub` with `ebooklib.epub.read_epub` + `BeautifulSoup` (decomposing `script`, `style`, `nav`), splitting `<p>`/`<div>`/`<br>` blocks into clean paragraphs. Parse `.txt` using chapter heading regex (`^(?:Chapter|Ch\.)\s+\d+.*$`).

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tools/lore-ingest && uv run pytest tests/test_ingest.py -v`
Expected: PASS (3/3).

- [ ] **Step 5: Commit**

```bash
git add tools/lore-ingest/lore_ingest/ingest.py tools/lore-ingest/tests/test_ingest.py
git commit -m "feat(lore-ingest): add idempotent EPUB/TXT ingestion and FTS5 search"
```

---

### Task 3: Stages 2 & 3 — Deterministic Term Mining, Aho-Corasick Concordance & Timeline Segmentation

**Files:**
- Create: `tools/lore-ingest/lore_ingest/mine.py`
- Create: `tools/lore-ingest/lore_ingest/timeline.py`
- Test: `tools/lore-ingest/tests/test_mine_timeline.py`

**Interfaces:**
- Consumes: `RulePack` from `lore_ingest.rules`, populated `novels`/`chapters`/`paragraphs` from `ingest.py`
- Produces:
  - `MineResult` dataclass (`terms_count: int`, `occurrences_count: int`)
  - `mine_novel(conn: sqlite3.Connection, novel_slug: str, rules: RulePack, seed_file: Path | None = None) -> MineResult`
  - `build_timeline(conn: sqlite3.Connection, novel_slug: str, category: str = "realm", bin_size: int = 25) -> list[dict]` (returns ordered arc/bin entries with `start_chapter`, `end_chapter`, `dominant_term`, `counts`)

- [ ] **Step 1: Write the failing tests in `tools/lore-ingest/tests/test_mine_timeline.py`**

Tests using a synthetic 4-chapter novel ingested via `ingest_file`:
1. `test_mine_filters_sentence_start_stopwords_and_tags_roles` *(Review Focus #3)*: text contains repeated `"The"`, `"After"`, `"Azure Lotus Palm"`, `"Qi Condensation Realm"`, and sentences with `"unleashed"` and `"backlash"`; asserts `"The"`/`"After"` are NOT in `terms`, `"Azure Lotus Palm"` is categorized as `ability`, `"Qi Condensation Realm"` as `realm`, and occurrences carry `intro`, `combat`, `cost_limit` roles.
2. `test_mine_seed_file_and_alias_folding_no_double_count` *(Review Focus #4)*: passes a seed file with `"Eighth Demon Sealing Hex"` and verifies overlapping mentions of `"Eighth Demon Sealing Hex"` and `"Eighth Hex"` fold cleanly with accurate non-inflated `total_mentions` and unique `roles_json`.
3. `test_build_timeline_detects_realm_progression_shift`: chapters 1–2 mention `Qi Condensation Realm`, chapters 3–4 mention `Foundation Establishment Realm`; with `bin_size=2`, asserts bin 1 dominant term is `Qi Condensation Realm` and bin 2 dominant term is `Foundation Establishment Realm`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tools/lore-ingest && uv run pytest tests/test_mine_timeline.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'lore_ingest.mine'`).

- [ ] **Step 3: Implement `mine.py` and `timeline.py`**

In `mine.py`: extract Title-Case 2–6 word n-grams (requiring mid-sentence occurrence or Hearst/suffix match), score candidates via PMI + chapter frequency (`>= rules.min_chapters` or Hearst match), merge optional `seed_file` lines, classify categories via `RulePack`, fold substring/plural aliases when co-occurring, and execute a single linear `ahocorasick.Automaton` pass (resolving longest-match-wins over overlapping spans) to populate `terms` and `occurrences` with deduplicated `roles_json`. In `timeline.py`: bin `occurrences` by `chapter_num` and compute dominant term per bin.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tools/lore-ingest && uv run pytest tests/test_mine_timeline.py -v`
Expected: PASS (3/3).

- [ ] **Step 5: Commit**

```bash
git add tools/lore-ingest/lore_ingest/mine.py tools/lore-ingest/lore_ingest/timeline.py tools/lore-ingest/tests/test_mine_timeline.py
git commit -m "feat(lore-ingest): add PMI/Hearst term mining, Aho-Corasick concordance, and timeline builder"
```

---

### Task 4: Stage 4 — Surgical Querying, Resumable Extraction Queue, Provenance Validator & CLI

**Files:**
- Create: `tools/lore-ingest/lore_ingest/query.py`
- Create: `tools/lore-ingest/lore_ingest/extract.py`
- Create: `tools/lore-ingest/lore_ingest/verify.py`
- Create: `tools/lore-ingest/lore_ingest/cli.py`
- Test: `tools/lore-ingest/tests/test_query_verify.py`

**Interfaces:**
- Consumes: `init_db`, `load_rules`, `ingest_file`, `search_fts`, `mine_novel`, `build_timeline`
- Produces:
  - `build_evidence_dossier(conn: sqlite3.Connection, novel_slug: str, term_name: str, roles: list[str] | None = None, context: int = 2, limit: int = 8) -> dict`
  - `get_passage(conn: sqlite3.Connection, citation_id: str, window: int = 5) -> list[dict]`
  - `run_extraction_jobs(conn: sqlite3.Connection, novel_slug: str, backend: str, out_dir: Path, category: str | None = None, limit: int = 20) -> dict` (supports `export-only`, `ollama`, `gemini-batch` JSONL export)
  - `VerifyResult` dataclass (`valid: bool`, `needs_review: bool`, `missing_citations: list[str]`, `ungrounded_citations: list[str]`, `issues: list[str]`)
  - `verify_card(conn: sqlite3.Connection, card: dict) -> VerifyResult`
  - CLI (`python -m lore_ingest {ingest,mine,timeline,query,extract,verify}`)

- [ ] **Step 1: Write the failing tests in `tools/lore-ingest/tests/test_query_verify.py`**

1. `test_build_evidence_dossier_and_get_passage`: builds a dossier for `"Azure Lotus Palm"` with `roles=["intro", "combat"]`, verifies deduplicated cited snippets include exact `citation_id`s and ±`context` paragraphs; verifies `get_passage` returns surrounding paragraphs.
2. `test_export_only_extraction_queue_is_resumable`: runs `run_extraction_jobs(..., backend="export-only")` twice and verifies `.md` dossier files are written, `extraction_jobs` rows reach `status='done'`, and the second run skips already-completed jobs without duplicating rows.
3. `test_verify_card_catches_missing_and_hallucinated_citations` *(Review Focus #5)*:
   - Card with 2 valid grounded citations → `valid=True`, `needs_review=False`.
   - Card with nonexistent citation `"synth:ch99:p0"` → `valid=False`, `missing_citations=["synth:ch99:p0"]`, `needs_review=True`.
   - Card citing an existing paragraph that does NOT contain the term or alias (even within ±1 neighbor) → `valid=False`, `ungrounded_citations=[...]`, `needs_review=True`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tools/lore-ingest && uv run pytest tests/test_query_verify.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'lore_ingest.query'`).

- [ ] **Step 3: Implement `query.py`, `extract.py`, `verify.py`, and `cli.py`**

Implement surgical role-balanced deduplicated dossier selection in `query.py`; resumable `extraction_jobs` queue in `extract.py` (writing Markdown dossiers for `export-only`, JSONL batch file for `gemini-batch`, and local HTTP `urllib` call to `http://localhost:11434/api/generate` for `ollama` with zero extra SDK deps); strict existence + ±1 neighbor term/alias grounding + `< 2` citation review flag in `verify.py`; and `argparse` subcommands in `cli.py`.

- [ ] **Step 4: Run full pytest suite**

Run: `cd tools/lore-ingest && uv run pytest -v`
Expected: PASS (all tests passing).

- [ ] **Step 5: Commit**

```bash
git add tools/lore-ingest/lore_ingest/query.py tools/lore-ingest/lore_ingest/extract.py tools/lore-ingest/lore_ingest/verify.py tools/lore-ingest/lore_ingest/cli.py tools/lore-ingest/tests/test_query_verify.py
git commit -m "feat(lore-ingest): add surgical query CLI, resumable extraction queue, and provenance validator"
```
