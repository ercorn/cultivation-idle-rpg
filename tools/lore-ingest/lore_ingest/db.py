from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]*$")
SCHEMA_VERSION = "2"

_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS pipeline_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS novels (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  source_file TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  chapter_count INTEGER NOT NULL,
  word_count INTEGER NOT NULL,
  ingested_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chapters (
  id INTEGER PRIMARY KEY,
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  chapter_num INTEGER NOT NULL,
  volume_num INTEGER,
  source_chapter_num TEXT,
  raw_title TEXT NOT NULL,
  chapter_kind TEXT NOT NULL DEFAULT 'main',
  word_count INTEGER NOT NULL,
  UNIQUE(novel_id, chapter_num)
);

CREATE TABLE IF NOT EXISTS paragraphs (
  id INTEGER PRIMARY KEY,
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  novel_slug TEXT NOT NULL,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  para_idx INTEGER NOT NULL,
  citation_id TEXT UNIQUE NOT NULL,
  text TEXT NOT NULL,
  text_sha256 TEXT NOT NULL,
  char_start INTEGER NOT NULL,
  char_end INTEGER NOT NULL,
  UNIQUE(chapter_id, para_idx)
);

CREATE VIRTUAL TABLE IF NOT EXISTS paragraphs_fts USING fts5(
  novel_slug,
  text,
  content='paragraphs',
  content_rowid='id',
  tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS paragraphs_ai AFTER INSERT ON paragraphs BEGIN
  INSERT INTO paragraphs_fts(rowid, novel_slug, text)
  VALUES (new.id, new.novel_slug, new.text);
END;

CREATE TRIGGER IF NOT EXISTS paragraphs_ad AFTER DELETE ON paragraphs BEGIN
  INSERT INTO paragraphs_fts(paragraphs_fts, rowid, novel_slug, text)
  VALUES ('delete', old.id, old.novel_slug, old.text);
END;

CREATE TRIGGER IF NOT EXISTS paragraphs_au AFTER UPDATE ON paragraphs BEGIN
  INSERT INTO paragraphs_fts(paragraphs_fts, rowid, novel_slug, text)
  VALUES ('delete', old.id, old.novel_slug, old.text);
  INSERT INTO paragraphs_fts(rowid, novel_slug, text)
  VALUES (new.id, new.novel_slug, new.text);
END;

CREATE TABLE IF NOT EXISTS terms (
  id INTEGER PRIMARY KEY,
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  canonical_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  aliases_json TEXT NOT NULL DEFAULT '[]',
  category TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  source TEXT NOT NULL,
  case_sensitive INTEGER NOT NULL DEFAULT 0,
  score REAL NOT NULL DEFAULT 0.0,
  first_chapter INTEGER NOT NULL,
  last_chapter INTEGER NOT NULL,
  total_mentions INTEGER NOT NULL,
  UNIQUE(novel_id, normalized_name)
);

CREATE TABLE IF NOT EXISTS occurrences (
  id INTEGER PRIMARY KEY,
  term_id INTEGER NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
  paragraph_id INTEGER NOT NULL REFERENCES paragraphs(id) ON DELETE CASCADE,
  chapter_num INTEGER NOT NULL,
  span_start INTEGER NOT NULL,
  span_end INTEGER NOT NULL,
  roles_json TEXT NOT NULL DEFAULT '[]',
  UNIQUE(term_id, paragraph_id, span_start)
);

CREATE TABLE IF NOT EXISTS extraction_jobs (
  id INTEGER PRIMARY KEY,
  novel_id INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,
  target_key TEXT NOT NULL,
  backend TEXT NOT NULL,
  status TEXT NOT NULL,
  request_key TEXT,
  batch_id TEXT,
  dossier_sha256 TEXT,
  prompt_version TEXT,
  model_name TEXT,
  supplied_citations_json TEXT NOT NULL DEFAULT '{}',
  citation_hashes_json TEXT NOT NULL DEFAULT '{}',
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

CREATE TABLE IF NOT EXISTS concept_links (
  id INTEGER PRIMARY KEY,
  novel_slug TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  v2_primitive TEXT NOT NULL,
  card_path TEXT,
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE(novel_slug, normalized_name, v2_primitive)
);

CREATE INDEX IF NOT EXISTS idx_paragraphs_novel_chapter
  ON paragraphs(novel_id, chapter_id);
CREATE INDEX IF NOT EXISTS idx_terms_novel_cat_score
  ON terms(novel_id, category, score DESC);
CREATE INDEX IF NOT EXISTS idx_occurrences_term_ch
  ON occurrences(term_id, chapter_num);
CREATE INDEX IF NOT EXISTS idx_occurrences_para
  ON occurrences(paragraph_id);
"""


def validate_slug(slug: str) -> str:
    if not isinstance(slug, str) or not SLUG_RE.match(slug):
        raise ValueError(
            f"Invalid novel slug {slug!r}: must match ^[a-z0-9][a-z0-9_-]*$"
        )
    return slug


def init_db(db_path: Path) -> sqlite3.Connection:
    db_path = Path(db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA temp_store = MEMORY;")
    conn.execute("PRAGMA cache_size = -65536;")
    conn.executescript(_SCHEMA_SQL)
    cur_ver = conn.execute(
        "SELECT value FROM pipeline_meta WHERE key = 'schema_version'"
    ).fetchone()
    if cur_ver is None:
        conn.execute(
            "INSERT INTO pipeline_meta(key, value) VALUES ('schema_version', ?)",
            (SCHEMA_VERSION,),
        )
        conn.commit()
    return conn


def load_card_schema() -> dict:
    schema_path = Path(__file__).resolve().parent / "schemas" / "lore_card.schema.json"
    return json.loads(schema_path.read_text(encoding="utf-8"))
