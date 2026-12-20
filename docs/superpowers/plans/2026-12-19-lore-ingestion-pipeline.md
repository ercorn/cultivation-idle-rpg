# Deterministic-First Novel Lore Ingestion Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the local Python + SQLite FTS5 `tools/lore-ingest/` pipeline that deterministically ingests EPUB/TXT novels, mines and indexes cultivation terms/abilities/realms with exact paragraph provenance, segments parallel-track timelines, serves stratified token-budgeted Evidence Dossiers, and strictly validates LLM-synthesized Lore Cards against exact book citations.

**Architecture:** A 4-stage funnel (`ingest` → `mine` → `timeline` → `query`/`extract`/`batch-import`/`verify`) isolated inside `tools/lore-ingest/` via `uv` and Python 3.12. All raw novels, SQLite indexes, curated overlays, dossiers, and cards live in `.lore-local/` (strictly `.gitignore`d). Extensible classification (with explicit `priority`), `context_role` cues, boilerplate filters, and per-novel overrides live in JSON rule packs.

**Tech Stack:** Python 3.12, `uv`, SQLite 3 (WAL + FTS5 `unicode61` with incremental sync triggers), `ebooklib`, `beautifulsoup4`, `lxml`, `pyahocorasick`, `pytest`.

**Spec:** [docs/superpowers/specs/2026-12-19-lore-ingestion-pipeline-design.md](../specs/2026-12-19-lore-ingestion-pipeline-design.md)

## Global Constraints

- `.lore-local/` is strictly `.gitignore`d; zero copyrighted text in git or tests (all unit/integration tests use synthetic mini-EPUB/TXT fixtures).
- Python 3.12+ isolated via `uv` inside `tools/lore-ingest/` (`uv run pytest`).
- Immutable citation IDs: `<novel_slug>:ch<chapter_num>:p<para_idx>` (1-indexed `chapter_num`, 0-indexed `para_idx`); `novel_slug` validated against `^[a-z0-9][a-z0-9_-]*$`.
- SQLite uses `PRAGMA foreign_keys=ON`, `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000`, `temp_store=MEMORY`, `cache_size=-65536`; FTS5 synced strictly via `AFTER INSERT`/`AFTER DELETE`/`AFTER UPDATE` triggers (never `INSERT OR REPLACE`, never per-book `VALUES('rebuild')`).
- Extensible JSON rule packs (`rules/base_rules.json` + optional `rules/novels/<slug>.json` + `.lore-local/curated/<slug>.json`); `corpus.sqlite` is rebuildable without losing human curation or completed `extraction_jobs` (keyed on stable `target_key`, never autoincrement `term_id`).
- Stages 1–3 (`ingest`, `mine`, `timeline`) plus `query` and `verify` are 100% deterministic with zero LLM calls.

## Review Focus

1. External-content FTS5 stays 100% consistent across insert, delete/cascade, and modified-novel replace (verified with `VALUES('integrity-check')`), and `sanitize_fts_query()` prevents syntax errors on `"Sequence 9: Seer"` and `"half-step"` (pinned in Task 2).
2. Noisy Quick Novel EPUB HTML (`<script>`, `<style>`, `<aside>`, `<div><p>` nesting, smart quotes, zero-width chars, BOM, frontmatter/stub spine items, monolithic XHTML) produces clean normalized paragraphs without duplication or crashes (pinned in Task 2).
3. Clause-bounded candidate grammar captures `"Sequence 9: Seer"`, `"8th Hex"`, `"Nine Transformations of the True Spirit"`, `"A.I. Chip"`, and 1-word domain/seed terms while filtering sentence-initial stopwords (`The`, `When`, `After`) and ALL-CAPS shouts (pinned in Task 3).
4. Aho-Corasick enforces strict word boundaries (never matches `"Art"` inside `"Earth"`, `"Hex"` inside `"Hexagon"`, `"Qi"` inside `"equipment"`), per-term `case_sensitive`, exact `(-span_len, start)` non-overlapping resolution, and safe alias folding (protects `Magus`/`Lotus`/`Genesis` from plural truncation and `First` vs `Eighth` / `False` vs `True` from merging) (pinned in Task 3).
5. `verify.py` drops the loose FTS-token bypass and catches nonexistent citations, cross-novel citations, out-of-dossier citations, paraphrased/missing `evidence_quote`s, chapter-boundary bleed, numeric mismatches (`10 layers` vs `9 layers`), and uncited claims; `extract.py` handles Ollama `stream:false`/`num_ctx:4096`/`done_reason` and full Gemini Batch export + `batch-import` round-trip (pinned in Task 4).

---

### Task 1: Project Scaffold, `.gitignore`, SQLite WAL + FTS5 Triggers & Rule Pack Loader

**Files:**
- Modify: `.gitignore` (append `.lore-local/`)
- Create: `tools/lore-ingest/pyproject.toml` (deps: `ebooklib`, `beautifulsoup4`, `lxml`, `pyahocorasick`; dev: `pytest`; `[project.scripts]: lore-ingest = "lore_ingest.cli:main"`)
- Create: `tools/lore-ingest/README.md` (CLI quickstart + `unicode61` non-stemming note)
- Create: `tools/lore-ingest/rules/base_rules.json`
- Create: `tools/lore-ingest/lore_ingest/__init__.py`
- Create: `tools/lore-ingest/lore_ingest/schemas/lore_card.schema.json`
- Create: `tools/lore-ingest/lore_ingest/db.py`
- Create: `tools/lore-ingest/lore_ingest/rules.py`
- Test: `tools/lore-ingest/tests/test_db_rules.py`

**Interfaces:**
- Consumes: none
- Produces:
  - `validate_slug(slug: str) -> str` (raises `ValueError` unless matching `^[a-z0-9][a-z0-9_-]*$`)
  - `init_db(db_path: Path) -> sqlite3.Connection` (enables WAL/FK/busy_timeout pragmas; creates `pipeline_meta`, `novels`, `chapters`, `paragraphs` with `novel_id`/`novel_slug`/`text_sha256`, `paragraphs_fts` with `ai`/`ad`/`au` triggers, `terms` with `case_sensitive`, `occurrences` with `span_start`/`span_end`/`UNIQUE`, stable-key `extraction_jobs` with `'exported'`/`'stale'` states, `concept_links`, and indexes)
  - `RulePack` dataclass (`categories: dict[str, CategoryRule]` with `priority`/`suffixes`/`hearst_patterns`/`exclude_phrases`, `context_roles: dict[str, list[str]]`, `boilerplate_patterns: list[str]`, `exclude_phrases: set[str]`, `stop_words: set[str]`, `min_chapters: int`, `rules_sha256: str`)
  - `load_rules(rules_dir: Path, novel_slug: str | None = None, curated_path: Path | None = None) -> RulePack`

- [ ] **Step 1: Write the failing tests in `tools/lore-ingest/tests/test_db_rules.py`**

Assert:
1. `init_db` creates all tables, triggers (`paragraphs_ai`, `paragraphs_ad`, `paragraphs_au`), enables `foreign_keys = 1`, and uses `WAL` (on file-backed DB).
2. `validate_slug` accepts `"issth"` / `"lotm-1"` and rejects `"bad:slug"` / `"Bad Slug"`.
3. `load_rules` merges `base_rules.json` + optional `novels/lotm.json`, preserves category `priority`, adds `acting_method` role, computes deterministic `rules_sha256`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tools/lore-ingest && uv run pytest tests/test_db_rules.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'lore_ingest'`).

- [ ] **Step 3: Implement scaffold, `.gitignore`, `base_rules.json`, `lore_card.schema.json`, `db.py`, and `rules.py`**

Add `.lore-local/` to `.gitignore`. Create `pyproject.toml`, `README.md`, `rules/base_rules.json` (with prioritized categories `ability`, `realm`, `item_pill`, `bloodline_pathway`, `faction`, `location`, `character`; roles `definition_cue`, `combat`, `breakthrough`, `cost_limit`, `evolution_upgrade`; `boilerplate_patterns`; `exclude_phrases`; `stop_words`), `lore_card.schema.json` (requiring `evidence_quote` and `[E#]` citations on summary & claims), `db.py`, and `rules.py`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tools/lore-ingest && uv run pytest tests/test_db_rules.py -v`
Expected: PASS (3/3).

- [ ] **Step 5: Commit**

```bash
git add .gitignore tools/lore-ingest/
git commit -m "feat(lore-ingest): scaffold WAL/FTS5 schema, triggers, shared card schema, and rule packs"
```

---

### Task 2: Stage 1 — Spine-Order EPUB/TXT Ingestion & Safe FTS5 Search (`ingest.py`)

**Files:**
- Create: `tools/lore-ingest/lore_ingest/ingest.py`
- Test: `tools/lore-ingest/tests/test_ingest.py`

**Interfaces:**
- Consumes: `init_db`, `validate_slug` from `lore_ingest.db`, `RulePack` from `lore_ingest.rules`
- Produces:
  - `IngestResult` dataclass (`novel_slug: str`, `skipped: bool`, `chapter_count: int`, `main_chapter_count: int`, `paragraph_count: int`, `word_count: int`)
  - `normalize_text(text: str) -> str` (NFKC, smart quotes/apostrophes/dashes, zero-width stripping)
  - `sanitize_fts_query(query: str, raw: bool = False) -> str`
  - `ingest_file(conn: sqlite3.Connection, file_path: Path, slug: str, rules: RulePack | None = None, title: str | None = None, author: str = "") -> IngestResult`
  - `search_fts(conn: sqlite3.Connection, query: str, novel_slug: str | None = None, limit: int = 20, raw: bool = False) -> list[dict]`

- [ ] **Step 1: Write the failing tests in `tools/lore-ingest/tests/test_ingest.py`**

Tests using synthetic fixtures in `tmp_path`:
1. `test_ingest_txt_bom_smart_quotes_and_safe_fts_search` *(Review Focus #1 & #2)*: ingests a `utf-8-sig` BOM `.txt` with `\r\n`, smart quotes (`’`), quoted dialogue starting with `"Chapter 99"`, and headings including `Chapter 1: Sequence 9: Seer` and `Chapter 2: Half-Step`. Verifies `citation_id` `<slug>:ch1:p0`, `text_sha256` populated, dialogue `"Chapter 99"` is NOT split into a chapter, and `search_fts(conn, "Sequence 9: Seer")` and `search_fts(conn, "half-step")` return exact hits without FTS5 syntax errors.
2. `test_ingest_idempotent_replace_marks_jobs_stale_and_passes_fts_integrity_check` *(Review Focus #1)*: re-ingesting unchanged file returns `skipped=True`; inserting a mock `extraction_jobs` row, modifying the file, and re-ingesting replaces rows cleanly (via `DELETE` + `INSERT`, never `INSERT OR REPLACE`), marks the job `'stale'`, removes stale FTS hits, and passes `INSERT INTO paragraphs_fts(paragraphs_fts) VALUES('integrity-check')`.
3. `test_ingest_noisy_epub_spine_order_and_leaf_blocks` *(Review Focus #2)*: builds a synthetic `.epub` with `<script>`, `<style>`, `<aside>`, nested `<div class="chapter-content"><p>...</p></div>`, `<br/><br/>` blocks, a tiny frontmatter page (`chapter_kind='frontmatter'`), and a monolithic XHTML with 2 internal chapter headings; asserts spine order, zero script/style/boilerplate leakage, zero `<div><p>` duplication, and clean heading splitting.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tools/lore-ingest && uv run pytest tests/test_ingest.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'lore_ingest.ingest'`).

- [ ] **Step 3: Implement `ingest.py`**

Implement `normalize_text`, `sanitize_fts_query`, strict `book.spine` EPUB iteration using `lxml` (decomposing `script, style, nav, head, noscript, svg, aside`, extracting leaf blocks only, stripping `rules.boilerplate_patterns`), `utf-8-sig`/`cp1252` TXT parsing, `chapter_kind` classification (`main|prologue|extra|frontmatter|note|stub`), atomic `DELETE FROM novels` + batched `executemany` insert with `text_sha256`, marking existing jobs `'stale'` on replace, and fast `novel_slug`-scoped `search_fts`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tools/lore-ingest && uv run pytest tests/test_ingest.py -v`
Expected: PASS (3/3).

- [ ] **Step 5: Commit**

```bash
git add tools/lore-ingest/lore_ingest/ingest.py tools/lore-ingest/tests/test_ingest.py
git commit -m "feat(lore-ingest): add spine-order EPUB/TXT ingestion, normalization, and safe FTS5 search"
```

---

### Task 3: Stages 2 & 3 — Clause-Bounded Mining, Word-Boundary Aho-Corasick & Parallel-Track Timeline

**Files:**
- Create: `tools/lore-ingest/lore_ingest/mine.py`
- Create: `tools/lore-ingest/lore_ingest/timeline.py`
- Test: `tools/lore-ingest/tests/test_mine_timeline.py`

**Interfaces:**
- Consumes: `RulePack` from `lore_ingest.rules`, populated `novels`/`chapters`/`paragraphs` from `ingest.py`
- Produces:
  - `MineResult` dataclass (`terms_count: int`, `occurrences_count: int`)
  - `mine_novel(conn: sqlite3.Connection, novel_slug: str, rules: RulePack, seed_file: Path | None = None, curated_file: Path | None = None) -> MineResult`
  - `build_timeline(conn: sqlite3.Connection, novel_slug: str, category: str = "realm", bin_size: int | None = None) -> list[dict]` (returns sliding-window dicts with `start_chapter`, `end_chapter`, `top_terms`, `dominant_term`, `inflection: bool`)

- [ ] **Step 1: Write the failing tests in `tools/lore-ingest/tests/test_mine_timeline.py`**

1. `test_mine_grammar_stopwords_and_sentence_scoped_roles` *(Review Focus #3)*: synthetic novel includes `"The"`, `"After"`, `"BOOM!"`, `"Sequence 9: Seer"`, `"Nine Transformations of the True Spirit"`, `"A.I. Chip"`, `"Foundation Establishment"`, and `"unleashed"`/`"backlash"` sentences (plus a `"cast a glance"` non-combat trap and `"Foundation Establishment"` NOT self-tagging `breakthrough`). Asserts stopwords/ALL-CAPS excluded, complex names captured, categories obey `priority`, and roles match strictly at sentence scope.
2. `test_mine_word_boundaries_case_sensitivity_and_safe_aliases` *(Review Focus #4)*: text includes `"Earth"`, `"Hexagon"`, `"equipment"`, `"Magus"`, `"Lotus"`, `"First Hex"`, `"Eighth Hex"`, `"Eighth Demon Sealing Hex"`, and lowercase `"seer"` vs `"Seer"`. Asserts zero substring false positives, `"Magus"`/`"Lotus"` never truncated to `"Magu"`/`"Lotu"`, `"First Hex"` and `"Eighth Hex"` stay separate, non-overlapping spans resolved via `(-span_len, start)`, `total_mentions` recomputed from final `occurrences`, and curated overlay preserves manual terms/blocklists across re-mining.
3. `test_build_timeline_sliding_window_and_parallel_tracks`: chapters 1–3 emphasize `Qi Condensation Realm` (+ `Iron Skin`), chapters 4–6 emphasize `Foundation Establishment Realm` (+ `Silver Skin`); verifies sliding-window `top_terms` retains parallel tracks and hysteresis marks the transition `inflection=True`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tools/lore-ingest && uv run pytest tests/test_mine_timeline.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'lore_ingest.mine'`).

- [ ] **Step 3: Implement `mine.py` and `timeline.py`**

In `mine.py`: ignore non-`main`/`prologue`/`extra` chapters; extract clause-bounded candidates (connectors, digits/ordinals/colons/hyphens, dotted acronyms, bracketed skills, 1-word rule/seed terms, excluding ALL-CAPS shouts); score with C-value + NPMI + length-aware DF floor; apply prioritized category classification; run safe alias folding (same category, no generic headwords, no conflicting numbers/qualifiers, safe plural rules); scan paragraphs with `automaton.iter()` storing `list[TermEntry]`, strict word boundaries, per-term `case_sensitive`, and `(-span_len, start)` non-overlapping interval scheduling; tag sentence-scoped `roles_json` excluding tokens inside the matched term; preserve `source='manual'` & apply curated overlay; recompute `terms` stats from final `occurrences`; store `rules_sha256` in `pipeline_meta`. In `timeline.py`: dynamic sliding windows (`win = clamp(chapter_count // 40, 10, 50)`, stride `win // 2`, or explicit `bin_size`), distinct-chapter ratio / burstiness weighting (`breakthrough` boosted), `top_terms`, and 2-window hysteresis.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd tools/lore-ingest && uv run pytest tests/test_mine_timeline.py -v`
Expected: PASS (3/3).

- [ ] **Step 5: Commit**

```bash
git add tools/lore-ingest/lore_ingest/mine.py tools/lore-ingest/lore_ingest/timeline.py tools/lore-ingest/tests/test_mine_timeline.py
git commit -m "feat(lore-ingest): add clause-bounded mining, word-boundary Aho-Corasick, and parallel-track timelines"
```

---

### Task 4: Stage 4 — Stratified Dossiers, Ollama/Gemini Batch Round-Trip, Strict Provenance Validator & CLI

**Files:**
- Create: `tools/lore-ingest/lore_ingest/query.py`
- Create: `tools/lore-ingest/lore_ingest/extract.py`
- Create: `tools/lore-ingest/lore_ingest/verify.py`
- Create: `tools/lore-ingest/lore_ingest/cli.py`
- Test: `tools/lore-ingest/tests/test_query_verify.py`

**Interfaces:**
- Consumes: `db`, `rules`, `ingest`, `mine`, `timeline`, `lore_card.schema.json`
- Produces:
  - `build_evidence_dossier(conn, novel_slug, term_name, roles=None, context=2, limit=8, max_tokens=1800, era=None) -> dict` (includes Coverage Header, merged windows, `[E1]`..`[En]` alias map, `dossier_sha256`, `citation_hashes`, numeric conflict flags)
  - `get_passage(conn, citation_id, window=5) -> list[dict]`
  - `run_extraction_jobs(conn, novel_slug, backend, out_dir, category=None, limit=20, model="qwen2.5:7b", timeout=180, retry_failed=False, recover_running=False) -> dict`
  - `import_gemini_batch(conn, output_jsonl: Path, cards_dir: Path) -> dict`
  - `VerifyResult` dataclass (`valid: bool`, `needs_review: bool`, `missing_citations: list[str]`, `ungrounded_citations: list[str]`, `numeric_mismatches: list[str]`, `risk_flags: list[str]`, `issues: list[str]`)
  - `verify_card(conn, card: dict, supplied_citations: set[str] | None = None) -> VerifyResult`
  - CLI (`ingest`, `mine`, `timeline`, `query`, `extract`, `batch-import`, `verify`, `status`, `terms`)

- [ ] **Step 1: Write the failing tests in `tools/lore-ingest/tests/test_query_verify.py`**

1. `test_dossier_merges_windows_respects_token_budget_and_emits_coverage_header`: verifies overlapping `±context` windows merge once, `alias` lookup resolves, `max_tokens` caps dossier size, `supplied_citations` maps `[E1]`..`[En]`, and Coverage Header reports `total_mentions` / `chapters_spanned` / `partial_coverage`.
2. `test_export_only_and_ollama_mock_round_trip`: runs `export-only` twice (resumable, idempotent, keyed on `target_key`), mocks Ollama `urllib` response verifying `stream: false`, `format`, `options.num_ctx == 4096`, `done_reason == "stop"`, and stale `'running'` recovery.
3. `test_gemini_batch_export_and_import_round_trip`: exports batch JSONL (`status='exported'`), imports out-of-order output JSONL containing 1 valid card, 1 `RECITATION` non-`STOP` failure, and 1 `error` line; verifies atomic card write, idempotent re-import, and accurate job statuses.
4. `test_verify_card_strict_provenance_checks` *(Review Focus #5)*:
   - Valid card with 2 unique grounded citations + exact `evidence_quote` + matching numbers → `valid=True`, `needs_review=False`.
   - Nonexistent citation → `missing_citations`.
   - Cross-novel citation or out-of-dossier citation → `valid=False`, `needs_review=True`.
   - Unrelated paragraph sharing only a generic word (`"realm"`) → rejected (`ungrounded_citations`).
   - Paraphrased/missing `evidence_quote` → rejected.
   - Numeric mismatch (`claim` says `"10 layers"`, quote says `"9 layers"`) → flagged in `numeric_mismatches`, `needs_review=True`.
   - Non-empty claim with `citations: []` → rejected.
   - Modified paragraph `text_sha256` drift → flagged in `risk_flags`, `needs_review=True`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd tools/lore-ingest && uv run pytest tests/test_query_verify.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'lore_ingest.query'`).

- [ ] **Step 3: Implement `query.py`, `extract.py`, `verify.py`, and `cli.py`**

Implement stratified era-aware token-budgeted dossiers with MMR dedup, merged windows, Coverage Header, and multi-era numeric conflict scanning in `query.py`. Implement resumable `extraction_jobs` queue in `extract.py` with opaque `[E#]`→`citation_id` mapping, shared `lore_card.schema.json`, Ollama `stream: false`/`format`/`num_ctx: 4096`/`timeout=180`/`done_reason` contract, and full Gemini Batch export + `import_gemini_batch()` atomic write. Implement strict `verify_card()` (no FTS-token bypass; exact normalized quote check, word-boundary term/alias match, numeric parity, negation/multi-term risk flags, `text_sha256` drift check, `>= 2` unique grounded citations). Wire all 9 CLI subcommands in `cli.py`.

- [ ] **Step 4: Run full pytest suite**

Run: `cd tools/lore-ingest && uv run pytest -v`
Expected: PASS (all tests passing).

- [ ] **Step 5: Commit**

```bash
git add tools/lore-ingest/lore_ingest/query.py tools/lore-ingest/lore_ingest/extract.py tools/lore-ingest/lore_ingest/verify.py tools/lore-ingest/lore_ingest/cli.py tools/lore-ingest/tests/test_query_verify.py
git commit -m "feat(lore-ingest): add stratified dossiers, Ollama/Gemini Batch round-trip, strict verifier, and CLI"
```
