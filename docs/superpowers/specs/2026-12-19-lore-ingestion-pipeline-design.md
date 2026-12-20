# Deterministic-First Novel Lore Ingestion & Provenance Pipeline — Design Specification

**Date:** 2026-12-19  
**Status:** Draft for Review (Hardened after Dual Adversarial Reviews)  
**Related Specs:** [2026-12-16-v2-grid-sim-design.md](./2026-12-16-v2-grid-sim-design.md)  
**Seed Reference List:** [cultivation-novels-reference.md](../../notes/cultivation-novels-reference.md)

---

## 1. Purpose & Success Criteria

Build a local, repeatable, **deterministic-first** ingestion and retrieval pipeline (`tools/lore-ingest/`) that processes full-length local cultivation/progression novels (starting with the 11 reference novels downloaded locally as EPUB/TXT, plus future additions) into a queryable, citation-backed SQLite corpus and structured Lore Cards—with **minimal LLM usage**, **zero web-scraping/API rate-limit failures**, and **100% verifiable provenance** back to exact book passages.

### Success Criteria
1. **Zero Copyrighted Text in Git:** Raw books, full-text SQLite indexes, and verbatim passage dossiers stay in `.lore-local/` (strictly `.gitignore`d). Only the pipeline code, extensible rule packs, and original reconciled game design data are committed.
2. **Deterministic-First Funnel (~98% Non-LLM):** Parsing, chapter/paragraph indexing, FTS5 search, clause-bounded phrase/C-value/NPMI mining, rule-based categorization, word-boundary Aho-Corasick concordance building, sentence-scoped context-role tagging, and sliding-window arc/timeline segmentation run 100% locally in Python + SQLite with zero LLM calls.
3. **Surgical On-Demand Retrieval (Zero Context Bloat):** Any human or AI agent can query a specific ability, realm, item, faction, or event and retrieve stratified, era-aware, token-budgeted passages (`--max-tokens 1800` default) with exact `(novel_slug, chapter_num, para_idx)` citations and a Dossier Coverage Header.
4. **Verifiable, Rate-Limit-Safe Synthesis:** Optional LLM extraction operates only on compact Evidence Dossiers via a resumable SQLite job queue supporting **local Ollama (GTX 1080 Ti, 11GB VRAM)**, **Gemini Batch API (async JSONL export + `batch-import`)**, or **export-only** mode. Every claim uses opaque `[E#]` prompt aliases mapped back to real `citation_id`s, carries a verbatim `evidence_quote`, and passes strict deterministic grounding checks.
5. **Extensible & Rebuildable:** Categories (with explicit `priority`), `context_role` tags, suffix/verb patterns, boilerplate filters, and per-novel overrides live in JSON rule packs. `corpus.sqlite` is a rebuildable derived index: human curation (manual terms, blocklists, forced overrides, alias merges) lives in overlay JSON and is re-applied idempotently after every re-mine.

---

## 2. Directory Layout & Git Hygiene

```text
tools/lore-ingest/                  # Committed to git
  README.md                         # Usage, workflow & unicode61 non-stemming notes
  pyproject.toml                    # Deps: ebooklib, beautifulsoup4, lxml, pyahocorasick; dev: pytest
                                    # [project.scripts]: lore-ingest = "lore_ingest.cli:main"
  rules/
    base_rules.json                 # Extensible categories (with priority), context_roles, boilerplate_patterns, exclude_phrases
    novels/                         # Optional per-novel overrides (e.g., lotm.json, issth.json, wmw.json)
  lore_ingest/
    __init__.py
    schemas/
      lore_card.schema.json         # Single source-of-truth schema for Ollama, Gemini Batch & verify.py
    db.py                           # SQLite WAL + FTS5 triggers + pipeline_meta + schema helpers
    rules.py                        # Rule pack loader & merger (base + per-novel + curated overlay)
    ingest.py                       # Stage 1: Spine-order EPUB/TXT parser -> normalized paragraphs + FTS5
    mine.py                         # Stage 2: Clause-bounded candidate grammar, C-value/NPMI, safe aliases, Aho-Corasick
    timeline.py                     # Stage 3: Dynamic sliding-window bursty progression & parallel-track arcs
    query.py                        # Stratified era-aware token-budgeted dossiers & FTS5 query sanitizer
    extract.py                      # Stage 4: Resumable queue (export-only, ollama, gemini-batch export + batch-import)
    verify.py                       # Deterministic quote/alias/numeric/polarity/drift provenance validator
    cli.py                          # `python -m lore_ingest` / `lore-ingest` CLI
  tests/
    test_db_rules.py
    test_ingest.py
    test_mine_timeline.py
    test_query_verify.py

.lore-local/                        # Strictly .gitignore'd (never committed)
  raw-novels/                       # Local EPUB/TXT files from Quick Novel
  seeds/                            # Optional canonical name lists (e.g., from wikis)
  curated/                          # Human overlays (<slug>.json: manual terms, blocklists, overrides, aliases)
  corpus.sqlite                     # Rebuildable SQLite + FTS5 source-of-truth database
  dossiers/                         # Exported Markdown/JSON Evidence Dossiers
  cards/                            # Synthesized Lore Cards (JSON) with citation IDs & hashes
```

CLI supports `--db`, `--rules-dir`, and `--data-dir` defaulting to repo-root `.lore-local/`.

---

## 3. Source-of-Truth SQLite Schema (`corpus.sqlite`)

Every connection opened by `init_db()` enforces:
```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA temp_store = MEMORY;
PRAGMA cache_size = -65536;
```

Every paragraph receives a deterministic citation address `<novel_slug>:ch<chapter_num>:p<para_idx>` (1-indexed `chapter_num`, 0-indexed `para_idx`), where `novel_slug` must match `^[a-z0-9][a-z0-9_-]*$` (preventing `:` parsing collisions).

```sql
CREATE TABLE pipeline_meta (
  key TEXT PRIMARY KEY,               -- e.g., 'rules_sha256', 'schema_version'
  value TEXT NOT NULL
);

CREATE TABLE novels (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,          -- validated ^[a-z0-9][a-z0-9_-]*$
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  source_file TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,        -- Idempotent re-ingest guard
  chapter_count INTEGER NOT NULL,
  word_count INTEGER NOT NULL,
  ingested_at TEXT NOT NULL
);

CREATE TABLE chapters (
  id INTEGER PRIMARY KEY,
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  chapter_num INTEGER NOT NULL,       -- 1-indexed sequential order within novel
  volume_num INTEGER,                 -- Parsed volume/book number if present
  source_chapter_num TEXT,            -- Original chapter label, e.g. '123.1', '0', 'Prologue'
  raw_title TEXT NOT NULL,
  chapter_kind TEXT NOT NULL DEFAULT 'main', -- 'main'|'prologue'|'extra'|'frontmatter'|'note'|'stub'
  word_count INTEGER NOT NULL,
  UNIQUE(novel_id, chapter_num)
);

CREATE TABLE paragraphs (
  id INTEGER PRIMARY KEY,
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  novel_slug TEXT NOT NULL,           -- Denormalized for fast FTS5 scoping
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  para_idx INTEGER NOT NULL,          -- 0-indexed paragraph within chapter
  citation_id TEXT UNIQUE NOT NULL,   -- '<slug>:ch<chapter_num>:p<para_idx>'
  text TEXT NOT NULL,                 -- NFKC, straight quotes, stripped zero-width chars
  text_sha256 TEXT NOT NULL,          -- First 16 hex chars of SHA-256(text) for drift detection
  char_start INTEGER NOT NULL,        -- Offset within chapter's normalized concatenated text
  char_end INTEGER NOT NULL,
  UNIQUE(chapter_id, para_idx)
);

-- External-content FTS5 synced incrementally by triggers (NO per-book VALUES('rebuild'), NO INSERT OR REPLACE)
CREATE VIRTUAL TABLE paragraphs_fts USING fts5(
  novel_slug,
  text,
  content='paragraphs',
  content_rowid='id',
  tokenize='unicode61'
);

CREATE TRIGGER paragraphs_ai AFTER INSERT ON paragraphs BEGIN
  INSERT INTO paragraphs_fts(rowid, novel_slug, text) VALUES (new.id, new.novel_slug, new.text);
END;
CREATE TRIGGER paragraphs_ad AFTER DELETE ON paragraphs BEGIN
  INSERT INTO paragraphs_fts(paragraphs_fts, rowid, novel_slug, text) VALUES ('delete', old.id, old.novel_slug, old.text);
END;
CREATE TRIGGER paragraphs_au AFTER UPDATE ON paragraphs BEGIN
  INSERT INTO paragraphs_fts(paragraphs_fts, rowid, novel_slug, text) VALUES ('delete', old.id, old.novel_slug, old.text);
  INSERT INTO paragraphs_fts(rowid, novel_slug, text) VALUES (new.id, new.novel_slug, new.text);
END;

CREATE TABLE terms (
  id INTEGER PRIMARY KEY,
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  canonical_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,      -- lowercase NFKC + apostrophe/ordinal normalized key
  aliases_json TEXT NOT NULL DEFAULT '[]',
  category TEXT NOT NULL,             -- Driven by rules/base_rules.json (flexible TEXT)
  tags_json TEXT NOT NULL DEFAULT '[]', -- Secondary category matches & extensible tags
  source TEXT NOT NULL,               -- 'mined' | 'seed' | 'manual'
  case_sensitive INTEGER NOT NULL DEFAULT 0, -- 1 for ambiguous/single-word terms (e.g., Seer, Dao)
  score REAL NOT NULL DEFAULT 0.0,    -- C-value / NPMI salience score
  first_chapter INTEGER NOT NULL,
  last_chapter INTEGER NOT NULL,
  total_mentions INTEGER NOT NULL,    -- Recomputed from final deduplicated occurrences
  UNIQUE(novel_id, normalized_name)
);

CREATE TABLE occurrences (
  id INTEGER PRIMARY KEY,
  term_id INTEGER NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
  paragraph_id INTEGER NOT NULL REFERENCES paragraphs(id) ON DELETE CASCADE,
  chapter_num INTEGER NOT NULL,       -- Denormalized for fast timeline queries
  span_start INTEGER NOT NULL,        -- Char start within paragraph.text
  span_end INTEGER NOT NULL,          -- Char end within paragraph.text
  roles_json TEXT NOT NULL DEFAULT '[]', -- e.g. ["definition_cue", "combat", "cost_limit"]
  UNIQUE(term_id, paragraph_id, span_start)
);

-- Stable job keys survive re-mining & re-ingesting (never keyed on autoincrement term_id)
CREATE TABLE extraction_jobs (
  id INTEGER PRIMARY KEY,
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,          -- 'term' | 'arc'
  target_key TEXT NOT NULL,           -- normalized_name or 'arc:<start>-<end>'
  backend TEXT NOT NULL,              -- 'ollama' | 'gemini-batch' | 'export-only'
  status TEXT NOT NULL,               -- 'pending'|'exported'|'running'|'done'|'failed'|'stale'
  request_key TEXT,                   -- Unique correlation key for Gemini Batch JSONL
  batch_id TEXT,
  dossier_sha256 TEXT,
  prompt_version TEXT,
  model_name TEXT,
  supplied_citations_json TEXT NOT NULL DEFAULT '{}', -- {"E1": "issth:ch45:p12", ...}
  dossier_path TEXT,
  card_path TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  duration_ms INTEGER,
  error_msg TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(novel_id, target_type, target_key, backend)
);

-- Cross-novel reconciliation links (maps lore terms -> unified v2 game primitives)
CREATE TABLE concept_links (
  id INTEGER PRIMARY KEY,
  novel_slug TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  v2_primitive TEXT NOT NULL,         -- e.g., 'mechanic:breakthrough_quality', 'realm:tier_2'
  card_path TEXT,
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE(novel_slug, normalized_name, v2_primitive)
);
```

Indexes: `occurrences(term_id, chapter_num)`, `occurrences(paragraph_id)`, `terms(novel_id, category, score DESC)`, `paragraphs(novel_id, chapter_id)`.

---

## 4. Extensible Rule Packs (`rules/base_rules.json` + `rules/novels/<slug>.json` + `.lore-local/curated/<slug>.json`)

- **`categories`**: Extensible map where each category specifies an explicit integer `priority` (deterministic tie-breaking; secondary matches stored in `tags_json`), `suffixes`, `hearst_patterns` (compiled **case-sensitively**), and `exclude_phrases`. Overly ambiguous bare suffixes like `"Soul"` or `"Step"` are excluded from generic base rules and handled via qualified phrases/per-novel packs.
- **`context_roles`**: Extensible map of multi-word/regex cues matched **strictly within the containing sentence (or ±100 chars around `span_start..span_end`)**, excluding tokens inside the matched term itself (so `"Foundation"` never self-tags `breakthrough`).
  - `definition_cue`: explicit definitional phrases (`"known as"`, `"is called"`, `"divided into"`, `"consists of"`, `"first volume"`). Distinct from `first_mention` / `early_mention` so foreshadowing doesn't starve definitions.
  - `combat`: (`r"\bcast\s+(?:the|a|his|her|this)\b"` excluding `glance|shadow|aside|doubt`, `"unleashed"`, `"shattered"`, `"dodged"`, `"deflected"`, `"slashed"`).
  - `breakthrough`: (`r"\bbroke\s+through\s+to\b"`, `"condensed"`, `"tribulation"`, `r"\bdigest(?:ed|ing)?\s+(?:the\s+)?potion\b"`, `"advancement"`, `"bottleneck"`).
  - `cost_limit`: (`"backlash"`, `"exhausted"`, `"cooldown"`, `"loss of control"`, `r"\bpay\s+(?:a|the)\s+price\b"`, `"drawback"`, `"side effect"`).
  - `evolution_upgrade`: (`"evolved"`, `"upgraded"`, `"great circle"`, `"mutated"`, `"perfected"`, `"second stage"`, `"weakness"`, `"countered"`, `"true nature"`).
- **`boilerplate_patterns`**: Regexes stripping scraper debris (`Translator:`, `Editor:`, `TL Note:`, `Previous Chapter`, `Next Chapter`, Patreon/watermark domains).
- **`exclude_phrases` & `stop_words`**: Filters sentence-initial stopwords (`The`, `When`, `After`, etc.), honorifics (`Elder`, `Patriarch`, `Senior Brother`), and generic cultivation modifiers (`Early Stage`, `Late Stage`, `Great Circle`, `Next Step`, `Right Palm`).
- **Curated Overlay (`.lore-local/curated/<slug>.json`):** Stores human-approved manual terms, blocklists, forced category overrides, and explicit alias maps (e.g., non-contiguous `"Eighth Hex"` → `"Eighth Demon Sealing Hex"`). Applied idempotently at the end of `mine_novel()`. `pipeline_meta.rules_sha256` warns when rules change after the last mine.

---

## 5. Pipeline Stages

### Stage 1: Deterministic EPUB/TXT Ingestion (`ingest.py`)
- **Normalization:** Opens `.txt` with `utf-8-sig` (fallback `cp1252` with warning); converts `\r\n` → `\n`; applies Unicode NFKC, folds smart quotes/apostrophes (`’` → `'`) and em/en dashes, strips zero-width chars (`\u200b`–`\u200d`, `\ufeff`, `\xa0`, `\u3000`).
- **EPUB Traversal (Spine-Order, Low-RAM):** Iterates strictly in OPF `spine` order (skipping `linear="no"`, `nav`, `cover`), using `lxml` with BeautifulSoup. Decomposes `script, style, nav, head, noscript, svg, aside`. Extracts **leaf blocks only** (`<p>`, `<li>`, `<blockquote>`, and leaf `<div>`s with no child block tags split on `<br><br>`) to avoid `<div><p>` double extraction. Detects and splits monolithic XHTML files containing multiple chapter headings.
- **Chapter Classification & Noise Guard:** Parses `volume_num`, `source_chapter_num`, and `chapter_kind` (`main|prologue|extra|frontmatter|note|stub`). Tiny chapters (`word_count < 80`), frontmatter, and translator notes are stored with their kind tag and excluded from mining/timeline.
- **Idempotent Replace:** Checks `source_sha256`. Unchanged files return `skipped=True`. Modified files execute `DELETE FROM novels WHERE slug = ?` + fresh `INSERT` inside a single transaction (never `INSERT OR REPLACE` on `paragraphs`, and never per-book `VALUES('rebuild')`; FTS5 triggers maintain incremental sync, followed by `VALUES('optimize')` after bulk ingest). Existing `extraction_jobs` for that novel are marked `'stale'` rather than deleted.

### Stage 2: Deterministic Term Mining & Word-Boundary Aho-Corasick (`mine.py`)
1. **Clause-Bounded Candidate Grammar:** Supports internal connectors (`of`, `the`, `in`, `to`, `and`), digits/ordinals/colons/hyphens (`Sequence 9: Seer`, `Rank 1 Acolyte`, `8th Hex`, `10-Pillar Foundation`), dotted acronyms (`A.I. Chip`), bracketed/quoted announcements (`[...]`), and explicit 1-word domain/seed terms (`Yuanfu`, `Seer`, `Nirvana`, `Dao`, `Qi`). Excludes ALL-CAPS shouts unless known, and strips leading articles/honorifics.
2. **Scoring & Pruning:** Uses **C-value** (suppresses nested sub-phrases) combined with **NPMI** and a length-aware DF floor (`max(2, int(0.002 * main_chapter_count))`, or `>= 1` chapter with `mentions >= 4` and a strong Hearst/rule hit). Prunes `count == 1` candidates per batch to keep RAM bounded on 50M-word novels.
3. **Safe Alias Folding:** Never folds across different categories, generic single headwords (`Hex`, `Realm`, `Soul`, `Dao`, `Qi`, `Core`, `King`, `Fist`, `Sword`, `Step`, `Rank`), or conflicting numbers/ordinals/qualifiers (`First` vs `Eighth`, `Iron` vs `Gold`, `False` vs `True`, `Low` vs `High`). Never strips trailing `-s` after `u/s/i` (protects `Magus`, `Lotus`, `Genesis`, `Chaos`, `Focus`, `Status`, `Nexus`).
4. **Word-Boundary Aho-Corasick Scan:** Uses `automaton.iter()` (storing `list[TermEntry]` per key, never a bare scalar or `iter_long()`). Enforces strict non-alphanumeric word boundaries, checks per-term `case_sensitive` (default `True` for single-word terms and high-lowercase-ratio common English words), resolves overlaps via exact interval scheduling sorted by `(-span_len, start)`, tags sentence-scoped `roles_json`, and recomputes final `terms.total_mentions`, `first_chapter`, and `last_chapter` directly from deduplicated `occurrences`.

### Stage 3: Dynamic Sliding-Window Timeline & Parallel-Track Arcs (`timeline.py`)
- Computes window size dynamically (`win = clamp(main_chapter_count // 40, 10, 50)`, stride `win // 2`).
- Scores terms per window using **distinct-chapter ratio** and **burstiness vs book-wide baseline** (weighting `breakthrough` hits higher) instead of raw counts—preventing legend/umbrella terms or single lore-dump chapters from drowning real progression.
- Returns `top_terms` per window (preserving parallel tracks like Qi + Body or Sorcerer + Arcanist + Knight) and requires ≥2 consecutive leading windows (hysteresis) before emitting a progression inflection point.

### Stage 4: Surgical Querying, Minimal-LLM Synthesis & Strict Verification
1. **Query & FTS5 Sanitizer (`query.py`):**
   - `sanitize_fts_query()` safely quotes literals (`"Sequence 9: Seer"`, `"half-step"`) by default (`--raw` opts into raw FTS5 syntax). Filters `novel_slug` directly inside `paragraphs_fts` for fast single-novel search.
   - `build_evidence_dossier()` uses **stratified, era-aware, token-budgeted selection** (`--max-tokens 1800` default, `--era <start>-<end>` optional): reserves earliest `definition_cue` (or `first_mention`), latest hit near `last_chapter`, peak density bursts, and ≥1 hit per requested role; merges overlapping `±context` windows before counting budget; applies Jaccard/MMR dedup against repetitive combat prose; emits a **Dossier Coverage Header** (`total_mentions`, `chapters_spanned`, `mentions_by_role`, `era_histogram`, `partial_coverage`, `aliases_matched`, and multi-era **numeric conflict detection**).
2. **Shared Schema & Resumable Synthesis (`extract.py`):**
   - Single source-of-truth JSON Schema (`lore_ingest/schemas/lore_card.schema.json`) shared across Ollama `format`, Gemini `responseJsonSchema`, and `verify.py`.
   - Prompts pass opaque local citation aliases `[E1]`–`[E8]`; Python maps them back deterministically to real `citation_id`s (zero ID typos/hallucinations). Every claim object requires `{ "text": "...", "evidence_quote": "5-25 word verbatim substring", "citations": ["E1"] }`; `summary` also carries citations. Unknown details use `"status": "unknown"` with empty claims (never uncited free-text).
   - **Ollama (`--backend ollama`):** `stream: false`, `format: LORE_CARD_SCHEMA`, `options: { num_ctx: 4096, num_predict: 1024, temperature: 0, seed: 42 }`, `timeout=180`, checks `done_reason == "stop"`, hard 1,800-token dossier cap, and startup recovery of stuck `'running'` rows.
   - **Gemini Batch (`--backend gemini-batch` + `batch-import`):** Exports valid JSONL (`key`, `request.contents`, `responseMimeType`, `responseJsonSchema`) setting `status='exported'`; `batch-import` ingests unordered output JSONL, handles `error` lines and `finishReason != "STOP"` (`RECITATION`, `MAX_TOKENS`, `SAFETY`), checks `dossier_sha256`, writes cards atomically (`.tmp` + `os.replace`), and runs `verify_card()` immediately.
   - **`export-only`:** Writes `.md`/`.json` dossiers to `.lore-local/dossiers/`.
3. **Strict Deterministic Validator (`verify.py`):**
   - **NO generic FTS-token bypass.** Enforces:
     1. Every `citation_id` exists in `paragraphs`, belongs to `card["novel"]`, and (when tied to a job) is in `supplied_citations`.
     2. Normalized `evidence_quote` is an exact substring of the **cited paragraph itself** (zero `±1` bleed for quotes).
     3. Canonical term or registered alias matches via word boundaries in the cited paragraph (same-chapter `para_idx - 1` allowed only as weak neighbor fallback, flagged for review).
     4. **Numeric parity:** Numbers/percentages (`\d+%?`) in `claim.text` must appear in the cited quote/paragraph(s).
     5. **Risk flags (`needs_review: true`):** Non-empty claim with `citations: []`, negation/polarity mismatch (`not`, `never`, `without`, `cannot`, `immune`), `text_sha256` drift since dossier creation, `first_chapter` mismatch, or `< 2` **unique** grounded citations.
4. **CLI (`python -m lore_ingest` / `lore-ingest`):** `ingest`, `mine`, `timeline`, `query`, `extract`, `batch-import`, `verify`, `status`, `terms`.

---

## 6. Reconciliation Into Game Data (`src/sim/data/v2/`)

The pipeline **never** mutates `src/sim/data/v2/` directly. Verified `.lore-local/cards/` are linked to unified game primitives via `concept_links` / `docs/notes/reconciliation/` and then manually curated into `src/sim/data/v2/{realms,abilities,items,skills,surfaces,biomes}.ts` while preserving citation IDs in design notes.

---

## 7. Testing & Verification Plan

- **Unit & Integration Tests (`tools/lore-ingest/tests/`):** Synthetic mini-EPUB/TXT fixtures (zero copyrighted text) covering WAL + FTS5 triggers + `integrity-check`, spine-order/noisy EPUB/BOM/smart-quote parsing, `sanitize_fts_query()`, clause-bounded candidate grammar + C-value/NPMI + safe alias folding (including `Magus`/`Lotus`/`Genesis` protection and `Eighth` vs `First` separation), word-boundary Aho-Corasick + `(-span_len, start)` overlap resolution, sliding-window parallel-track timelines, stratified token-budgeted dossiers, mocked Ollama (`stream: false`, `done_reason`), Gemini Batch export + `batch-import` round-trip, and strict `verify.py` (rejecting nonexistent, cross-novel, out-of-dossier, paraphrased quote, and numeric-mismatch claims).
- **Real-World Smoke Test:** Run Stages 1–3 on the user's first downloaded EPUB in `.lore-local/raw-novels/`, inspect `lore-ingest status`, `lore-ingest terms`, and `lore-ingest query`, and tune `rules/base_rules.json` / `.lore-local/curated/<slug>.json`.
