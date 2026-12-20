# Deterministic-First Novel Lore Ingestion & Provenance Pipeline — Design Specification

**Date:** 2026-12-19  
**Status:** Draft for Review  
**Related Specs:** [2026-12-16-v2-grid-sim-design.md](./2026-12-16-v2-grid-sim-design.md)  
**Seed Reference List:** [cultivation-novels-reference.md](../../notes/cultivation-novels-reference.md)

---

## 1. Purpose & Success Criteria

Build a local, repeatable, **deterministic-first** ingestion and retrieval pipeline (`tools/lore-ingest/`) that processes full-length local cultivation/progression novels (starting with the 11 reference novels downloaded locally as EPUB/TXT, plus future additions) into a queryable, citation-backed SQLite corpus and structured Lore Cards—with **minimal LLM usage**, **zero web-scraping/API rate-limit failures**, and **100% verifiable provenance** back to exact book passages.

### Success Criteria
1. **Zero Copyrighted Text in Git:** Raw books, full-text SQLite indexes, and verbatim passage dossiers stay in `.lore-local/` (strictly `.gitignore`d). Only the pipeline code, extensible rule packs, and original reconciled game design data are committed.
2. **Deterministic-First Funnel (~98% Non-LLM):** Parsing, chapter/paragraph indexing, FTS5 search, Title-Case/PMI phrase mining, rule-based categorization, Aho-Corasick concordance building, context-role tagging, and arc/timeline segmentation run 100% locally in Python + SQLite with zero LLM calls.
3. **Surgical On-Demand Retrieval (Zero Context Bloat):** Any human or AI agent can query a specific ability, realm, item, faction, or event and retrieve only the 5–10 highest-signal passages with exact `(novel_id, chapter_num, para_idx)` citations.
4. **Verifiable, Rate-Limit-Safe Synthesis:** Optional LLM extraction operates only on compact Evidence Dossiers (~1,000–2,000 tokens each) via a resumable SQLite job queue supporting **local Ollama (GTX 1080 Ti)**, **Gemini Batch API (async JSONL)**, or **export-only** mode. Every synthesized claim must cite supplied paragraph IDs and pass deterministic grounding checks.
5. **Extensible Organization:** Categories, `context_role` tags, suffix/verb patterns, and per-novel overrides live in JSON rule packs—adding new novels, tags, or classification rules never requires schema migrations or code rewrites.

---

## 2. Directory Layout & Git Hygiene

```text
tools/lore-ingest/                  # Committed to git
  README.md                         # Usage & workflow guide
  pyproject.toml                    # Python dependencies (ebooklib, beautifulsoup4, pyahocorasick, pytest)
  rules/
    base_rules.json                 # Extensible categories, context_roles, Hearst/suffix/verb patterns
    novels/                         # Optional per-novel overrides (e.g., lotm.json, issth.json)
  lore_ingest/
    __init__.py
    db.py                           # SQLite + FTS5 schema & connection helpers
    rules.py                        # Rule pack loader & merger (base + per-novel)
    ingest.py                       # Stage 1: EPUB/TXT parser -> novels, chapters, paragraphs, FTS5
    mine.py                         # Stage 2: Orthographic Title-Case n-grams, PMI, Hearst classifier, Aho-Corasick
    timeline.py                     # Stage 3: Chapter-curve progression & arc segmentation
    query.py                        # On-demand surgical passage & Evidence Dossier builder
    extract.py                      # Stage 4: Resumable job queue (ollama / gemini-batch / export-only)
    verify.py                       # Deterministic citation & grounding validator
    cli.py                          # Unified CLI entrypoint (`python -m lore_ingest ...`)
  tests/
    test_ingest.py
    test_mine.py
    test_query_verify.py

.lore-local/                        # Strictly .gitignore'd (never committed)
  raw-novels/                       # Local EPUB/TXT files from Quick Novel
  seeds/                            # Optional canonical name lists (e.g., from wikis)
  corpus.sqlite                     # Source-of-truth SQLite + FTS5 database
  dossiers/                         # Exported Markdown/JSON Evidence Dossiers
  cards/                            # Synthesized Lore Cards (JSON) with citation IDs
```

---

## 3. Source-of-Truth SQLite Schema (`corpus.sqlite`)

Every paragraph receives a stable, deterministic citation address formatted as `<novel_slug>:ch<chapter_num>:p<para_idx>` (e.g., `issth:ch45:p12`).

```sql
-- Books ingested from .lore-local/raw-novels/
CREATE TABLE novels (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,          -- e.g. 'issth', 'awe', 'lotm'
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
  chapter_num INTEGER NOT NULL,       -- 1-indexed sequential order
  raw_title TEXT NOT NULL,
  word_count INTEGER NOT NULL,
  UNIQUE(novel_id, chapter_num)
);

CREATE TABLE paragraphs (
  id INTEGER PRIMARY KEY,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  para_idx INTEGER NOT NULL,          -- 0-indexed paragraph within chapter
  citation_id TEXT UNIQUE NOT NULL,   -- '<slug>:ch<chapter_num>:p<para_idx>'
  text TEXT NOT NULL,
  char_start INTEGER NOT NULL,
  char_end INTEGER NOT NULL,
  UNIQUE(chapter_id, para_idx)
);

-- Instant millisecond full-text search across all novels
CREATE VIRTUAL TABLE paragraphs_fts USING fts5(
  text,
  content='paragraphs',
  content_rowid='id',
  tokenize='unicode61'
);

-- Discovered or seeded terms (abilities, realms, items, factions, etc.)
CREATE TABLE terms (
  id INTEGER PRIMARY KEY,
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  canonical_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,      -- lowercase trimmed key
  aliases_json TEXT NOT NULL DEFAULT '[]',
  category TEXT NOT NULL,             -- Driven by rules/base_rules.json (not a rigid SQL enum)
  tags_json TEXT NOT NULL DEFAULT '[]', -- Extensible multi-tag metadata
  source TEXT NOT NULL,               -- 'mined' | 'seed' | 'manual'
  score REAL NOT NULL DEFAULT 0.0,    -- PMI / frequency salience score
  first_chapter INTEGER NOT NULL,
  last_chapter INTEGER NOT NULL,
  total_mentions INTEGER NOT NULL,
  UNIQUE(novel_id, normalized_name)
);

-- Exact provenance links from every term back to every paragraph where it appears
CREATE TABLE occurrences (
  id INTEGER PRIMARY KEY,
  term_id INTEGER NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
  paragraph_id INTEGER NOT NULL REFERENCES paragraphs(id) ON DELETE CASCADE,
  chapter_num INTEGER NOT NULL,       -- Denormalized for fast timeline queries
  matched_text TEXT NOT NULL,
  roles_json TEXT NOT NULL DEFAULT '[]' -- e.g. ["intro", "combat", "cost_limit"]
);

-- Resumable LLM / dossier extraction job queue (rate-limit & crash safe)
CREATE TABLE extraction_jobs (
  id INTEGER PRIMARY KEY,
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,          -- 'term' | 'arc'
  target_ref TEXT NOT NULL,           -- term_id or arc range
  backend TEXT NOT NULL,              -- 'ollama' | 'gemini-batch' | 'export-only'
  status TEXT NOT NULL,               -- 'pending' | 'running' | 'done' | 'failed'
  dossier_path TEXT,
  card_path TEXT,
  error_msg TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(novel_id, target_type, target_ref, backend)
);
```

Indexes on `occurrences(term_id, chapter_num)`, `occurrences(paragraph_id)`, and `terms(novel_id, category, score DESC)` keep queries instantaneous across 25,000+ chapters.

---

## 4. Extensible Rule Packs (`rules/base_rules.json` + `rules/novels/<slug>.json`)

To ensure new novels, categories, and tags can be added without modifying Python code, all classification and context-role heuristics live in merged JSON rule packs:

- **`categories`**: Extensible map of category names (`ability`, `realm`, `item_pill`, `bloodline_pathway`, `faction`, `location`, `character`, plus any future categories like `formation_array`, `alchemy_recipe`, `dao_law`). Each category defines:
  - `suffixes`: e.g. `["Hex", "Palm", "Sword", "Fist", "Art", "Technique", "Spell", "Incantation", "Step", "Slash"]` for `ability`; `["Realm", "Stage", "Layer", "Sequence", "Circle", "Boundary", "Soul"]` for `realm`.
  - `hearst_patterns`: regexes capturing explicit introductions (e.g., `(?:mastered|unleashed|cast|comprehended)\s+(?:the\s+)?([A-Z][\w'-]+(?:\s+[A-Z][\w'-]+){0,5})`).
- **`context_roles`**: Extensible map of role tags applied to each occurrence based on local sentence/paragraph cue words:
  - `intro`: first 3 appearances of a term, or cue phrases (`"known as"`, `"called"`, `"divided into"`, `"consists of"`, `"first layer"`).
  - `combat`: (`"struck"`, `"unleashed"`, `"cast"`, `"shattered"`, `"dodged"`, `"wound"`, `"exploded"`, `"deflected"`).
  - `breakthrough`: (`"broke through"`, `"condensed"`, `"tribulation"`, `"digested"`, `"advancement"`, `"bottleneck"`, `"foundation"`).
  - `cost_limit`: (`"drained"`, `"backlash"`, `"exhausted"`, `"cooldown"`, `"madness"`, `"loss of control"`, `"price"`, `"drawback"`).
  - *Extensible:* Add `acting_method`, `crafting`, `diplomacy`, etc. simply by adding keys to `context_roles`.
- **Per-Novel Overrides (`rules/novels/<slug>.json`):** Optionally appends novel-specific suffixes, stop-phrases, or alias rules (e.g., `lotm.json` adding `Sequence \d+`, `Pathway`, `Acting Method`, `Potion`, `Sefirah`; `wmw.json` adding `A.I. Chip`, `Rank \d+`, `Bloodline`, `Innate Spell`).

---

## 5. Pipeline Stages

### Stage 1: Deterministic EPUB/TXT Ingestion (`ingest.py`)
- Reads EPUB (`ebooklib` + `BeautifulSoup`) or plain `.txt` files from `.lore-local/raw-novels/`.
- Normalizes whitespace, strips translator footnotes/nav boilerplate cleanly, detects chapter boundaries (spine items in EPUB; heading regex fallback for TXT), and splits chapters into numbered paragraphs.
- Computes `source_sha256` so re-running `ingest` skips unchanged books idempotently.
- Populates `novels`, `chapters`, `paragraphs`, and rebuilds `paragraphs_fts`.

### Stage 2: Deterministic Term Mining & Aho-Corasick Indexing (`mine.py`)
1. **Candidate Discovery (Zero LLM):**
   - Extracts Title-Case n-grams (`2–6` words, plus single-word domain matches) while filtering sentence-initial capitalization false positives (keeping a term only if it appears mid-sentence or matches a strong domain rule).
   - Scores multi-word candidates using **Pointwise Mutual Information (PMI)** + chapter document frequency (`min_chapters >= 2` or explicit Hearst-pattern hit).
   - Merges optional manual/wiki seed lists from `.lore-local/seeds/<slug>.txt`.
2. **Rule-Based Categorization & Alias Folding:**
   - Assigns `category` and `tags_json` via merged rule packs.
   - Folds obvious substring/plural aliases (e.g., *"Eighth Demon Sealing Hex"* ↔ *"Eighth Hex"*) when they co-occur within the same chapters.
3. **Aho-Corasick Concordance Pass:**
   - Builds a single `pyahocorasick` automaton per novel and streams all paragraphs once in linear time ($O(N)$), recording every match in `occurrences` along with its deterministic `roles_json` tags (`intro`, `combat`, `breakthrough`, `cost_limit`, etc.).

### Stage 3: Deterministic Timeline & Arc Segmentation (`timeline.py`)
- Computes each `realm` and major `location`/`faction` term's mention density across sliding chapter windows (e.g., 25-chapter bins).
- Detects **progression inflection points** (where a new realm overtakes the previous realm, or a new primary location/faction dominates) to produce a deterministic chapter-range **Arc & Timeline Map** without spending a single LLM token.

### Stage 4: Surgical Querying, Minimal-LLM Synthesis & Verification (`query.py`, `extract.py`, `verify.py`)
1. **On-Demand Surgical Reading (`query.py`):**
   - `query term "<name>" --novel <slug> --roles intro,combat,cost_limit --context 2 --limit 8` selects a balanced, deduplicated set of high-signal passages (first appearance + top role-tagged hits spaced across the book) with ±`context` surrounding paragraphs and exact `citation_id` headers.
   - `query passage <citation_id> --window 5` prints raw surrounding paragraphs for human or agent inspection.
   - `query fts "<fts5 query>" --novel <slug>` runs instant full-text search across all indexed books.
2. **Compact Evidence Dossier & Resumable Synthesis (`extract.py`):**
   - Generates a compact Evidence Dossier (~1,000–2,000 tokens) per high-priority term/arc and queues it in `extraction_jobs`.
   - Supports three backends:
     - `ollama`: Local 4-bit model on GTX 1080 Ti (e.g., `qwen2.5:7b` or `llama3.1:8b`), \$0 cost, zero rate limits, pause/resume anytime.
     - `gemini-batch`: Emits a single async JSONL batch file for Gemini Batch API (50% cost, avoids interactive RPM/TPM limits) and ingests the completed output JSONL.
     - `export-only`: Writes `.md` dossiers to `.lore-local/dossiers/` for manual review or ad-hoc chat use.
   - Output schema (`LoreCard` JSON):
     ```json
     {
       "novel": "awe",
       "term": "Undying Skin",
       "category": "ability",
       "summary": "First volume of the Undying Codex; tempers skin through Iron, Bronze, Silver, and Gold stages.",
       "mechanics": {
         "effects": [{ "text": "Extreme physical defense; unlocks Throat Crushing Grasp.", "citations": ["awe:ch58:p11"] }],
         "costs_and_limits": [{ "text": "Requires medicinal baths and intense physical endurance.", "citations": ["awe:ch55:p4"] }],
         "prerequisites": [{ "text": "Unknown from excerpts", "citations": [] }]
       },
       "first_chapter": 54,
       "needs_review": false
     }
     ```
3. **Deterministic Provenance Validator (`verify.py`):**
   - Verifies every `citation_id` exists in `paragraphs`.
   - Verifies the cited paragraph (or ±1 neighbor) contains the term, an alias, or a matched FTS token (flags hallucinated citations immediately).
   - Flags `needs_review: true` if a card has `< 2` grounded citations or timeline inconsistencies, and outputs a concise verification report pointing straight to the exact `query passage` commands needed to inspect flagged cards.

---

## 6. Reconciliation Into Game Data (`src/sim/data/v2/`)

The pipeline **never** mutates `src/sim/data/v2/` directly. Reconciliation happens in an explicit, human-reviewed step:
1. Verified `.lore-local/cards/` are reviewed alongside `docs/notes/reconciliation/` to unify overlapping systems across the 11 novels (e.g., mapping *ISSTH* Foundation Quality, *AWE* 5-Part Body Tempering, *WMW* Bloodline Purity, *ToMA* Cognitive Comprehension, and *LoTM* Acting/Digestion into our core simulation primitives).
2. Original, balanced game entries are written into `src/sim/data/v2/{realms,abilities,items,skills,surfaces,biomes}.ts` while keeping citation IDs in our design notes so any mechanic can always be traced back to the exact novel passages that inspired it.

---

## 7. Testing & Verification Plan

- **Unit & Integration Tests (`tools/lore-ingest/tests/`):**
  - Synthetic mini-EPUB and TXT fixtures (zero copyrighted text in tests) exercising:
    1. Idempotent ingestion, chapter/paragraph indexing, and FTS5 search (`test_ingest.py`).
    2. Title-Case/PMI mining, extensible rule-pack merging, alias folding, Aho-Corasick occurrence indexing, and `context_role` tagging (`test_mine.py`).
    3. Surgical Evidence Dossier retrieval, `export-only` job queue idempotency, and `verify.py` catching both missing and ungrounded/hallucinated citations (`test_query_verify.py`).
- **Real-World Smoke Test:** Run Stages 1–3 on the user's first downloaded EPUB in `.lore-local/raw-novels/` and inspect top mined abilities/realms + `query_corpus.py` snippets to tune `rules/base_rules.json`.
