import json
from pathlib import Path

import pytest

from lore_ingest.db import init_db, validate_slug
from lore_ingest.rules import load_rules


def test_init_db_creates_schema_triggers_and_wal(tmp_path: Path):
    conn = init_db(tmp_path / "corpus.sqlite")
    objects = {
        row[0]
        for row in conn.execute(
            "SELECT name FROM sqlite_master WHERE type IN ('table', 'view', 'trigger')"
        ).fetchall()
    }
    for expected in {
        "pipeline_meta",
        "novels",
        "chapters",
        "paragraphs",
        "paragraphs_fts",
        "paragraphs_ai",
        "paragraphs_ad",
        "paragraphs_au",
        "terms",
        "occurrences",
        "extraction_jobs",
        "concept_links",
    }:
        assert expected in objects
    assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
    assert conn.execute("PRAGMA journal_mode").fetchone()[0].lower() == "wal"
    conn.close()


def test_validate_slug():
    assert validate_slug("issth") == "issth"
    assert validate_slug("lotm-1_v2") == "lotm-1_v2"
    with pytest.raises(ValueError):
        validate_slug("bad:slug")
    with pytest.raises(ValueError):
        validate_slug("Bad Slug")
    with pytest.raises(ValueError):
        validate_slug("")


def test_load_rules_merges_override_and_hashes_deterministically(tmp_path: Path):
    rules_dir = tmp_path / "rules"
    (rules_dir / "novels").mkdir(parents=True)
    (rules_dir / "base_rules.json").write_text(
        json.dumps(
            {
                "min_chapters": 2,
                "stop_words": ["The", "After"],
                "exclude_phrases": ["Early Stage"],
                "boilerplate_patterns": [r"^Translator:.*"],
                "categories": {
                    "ability": {
                        "priority": 20,
                        "suffixes": ["Palm", "Hex"],
                        "hearst_patterns": [],
                        "exclude_phrases": [],
                    },
                    "realm": {
                        "priority": 30,
                        "suffixes": ["Realm", "Stage"],
                        "hearst_patterns": [],
                        "exclude_phrases": [],
                    },
                },
                "context_roles": {
                    "definition_cue": ["known as"],
                    "combat": ["unleashed"],
                },
            }
        ),
        encoding="utf-8",
    )
    (rules_dir / "novels" / "lotm.json").write_text(
        json.dumps(
            {
                "categories": {
                    "bloodline_pathway": {
                        "priority": 25,
                        "suffixes": ["Pathway", "Sequence"],
                        "hearst_patterns": [],
                        "exclude_phrases": [],
                    },
                },
                "context_roles": {
                    "acting_method": ["digest", "acting"],
                },
            }
        ),
        encoding="utf-8",
    )
    pack_a = load_rules(rules_dir, novel_slug="lotm")
    pack_b = load_rules(rules_dir, novel_slug="lotm")
    assert "ability" in pack_a.categories
    assert pack_a.categories["realm"].priority == 30
    assert "bloodline_pathway" in pack_a.categories
    assert "acting_method" in pack_a.context_roles
    assert "The" in pack_a.stop_words
    assert "early stage" in pack_a.exclude_phrases
    assert len(pack_a.rules_sha256) == 64
    assert pack_a.rules_sha256 == pack_b.rules_sha256
