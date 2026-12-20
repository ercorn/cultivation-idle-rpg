import json
from pathlib import Path

import pytest

from lore_ingest.cli import main as cli_main
from lore_ingest.db import init_db
from lore_ingest.extract import import_gemini_batch, run_extraction_jobs
from lore_ingest.ingest import ingest_file, search_fts
from lore_ingest.mine import mine_novel
from lore_ingest.query import build_evidence_dossier, format_dossier_markdown
from lore_ingest.rules import load_rules
from lore_ingest.timeline import build_timeline
from lore_ingest.verify import verify_card

RULES_DIR = Path(__file__).resolve().parent.parent / "rules"
_FILLER = (
    "A gentle breeze moved across the courtyard garden as distant birds drifted over the bamboo hills "
    "and quiet lantern light shimmered against the damp stone path while the evening bells echoed softly "
    "through the tranquil village valley below the ridge line and clouds shifted overhead."
)


def _ingest_txt(conn, tmp_path: Path, slug: str, chapters: list[tuple[str, list[str]]], rules):
    lines: list[str] = []
    for title, paras in chapters:
        lines.append(title)
        lines.extend(paras)
        lines.append(_FILLER)
        lines.append(_FILLER)
        lines.append("")
    p = tmp_path / f"{slug}.txt"
    p.write_text("\n".join(lines), encoding="utf-8")
    ingest_file(conn, p, slug=slug, rules=rules)


def test_critical_slug_validation_and_safe_artifact_paths(tmp_path: Path):
    rules = load_rules(RULES_DIR)
    with pytest.raises(ValueError):
        load_rules(RULES_DIR, novel_slug="../evil")

    conn = init_db(tmp_path / "corpus.sqlite")
    _ingest_txt(
        conn,
        tmp_path,
        "safe-novel",
        [
            (
                "Chapter 1: Paths",
                [
                    "He activated [Attack/../../escape] during the duel and watched the dust settle calmly.",
                    "Again [Attack/../../escape] echoed loudly across the silent northern canyon.",
                ],
            ),
            (
                "Chapter 2: Repeat",
                [
                    "He practiced [Attack/../../escape] once more beside the quiet pond in the morning.",
                ],
            ),
        ],
        rules,
    )
    curated = tmp_path / "curated.json"
    curated.write_text(
        json.dumps({"manual_terms": [{"canonical_name": "Attack/../../escape", "category": "ability"}]}),
        encoding="utf-8",
    )
    rules_cur = load_rules(RULES_DIR, curated_path=curated)
    mine_novel(conn, "safe-novel", rules_cur, curated_file=curated)
    out_dir = tmp_path / "out"
    res = run_extraction_jobs(
        conn, "safe-novel", backend="export-only", out_dir=out_dir, limit=10
    )
    assert res["processed"] >= 1
    for row in conn.execute("SELECT dossier_path FROM extraction_jobs").fetchall():
        dp = Path(row["dossier_path"]).resolve()
        assert dp.is_relative_to(out_dir.resolve())

    with pytest.raises(ValueError):
        mine_novel(conn, "bad:slug", rules)
    with pytest.raises(ValueError):
        build_timeline(conn, "bad:slug")
    with pytest.raises(ValueError):
        build_evidence_dossier(conn, "bad:slug", "anything")
    with pytest.raises(ValueError):
        run_extraction_jobs(conn, "bad:slug", backend="export-only", out_dir=out_dir)
    conn.close()


def test_critical_fts_hyphenated_slug_exact_match(tmp_path: Path):
    rules = load_rules(RULES_DIR)
    conn = init_db(tmp_path / "corpus.sqlite")
    _ingest_txt(
        conn,
        tmp_path,
        "lotm-1_v2",
        [("Chapter 1: Main", ["The Crimson Moon rose quietly above the foggy harbor."])],
        rules,
    )
    _ingest_txt(
        conn,
        tmp_path,
        "lotm-1_v2-extra",
        [("Chapter 1: Side", ["The Crimson Moon flashed brightly above the eastern spire."])],
        rules,
    )

    hits = search_fts(conn, "Crimson Moon", novel_slug="lotm-1_v2")
    assert len(hits) == 1
    assert hits[0]["novel_slug"] == "lotm-1_v2"
    conn.close()


def test_important_mining_precision_leading_connectors_and_hearst_weight(tmp_path: Path):
    rules = load_rules(RULES_DIR)
    conn = init_db(tmp_path / "corpus.sqlite")
    _ingest_txt(
        conn,
        tmp_path,
        "prec",
        [
            (
                "Chapter 1: Travel",
                [
                    "They entered Dark Mountain Range and visited Atom Institution under Lord of Hell's watchful gaze.",
                    "They walked back from Dark Mountain Range and studied at Atom Institution until dusk.",
                ],
            ),
            (
                "Chapter 2: Return",
                [
                    "Inside Dark Mountain Range, disciples from Atom Institution feared the Lord of Hell.",
                ],
            ),
        ],
        rules,
    )
    mine_novel(conn, "prec", rules)
    names = {
        r["normalized_name"]: r["category"]
        for r in conn.execute("SELECT normalized_name, category FROM terms").fetchall()
    }
    assert "of hell" not in names
    assert names.get("dark mountain range") == "location"
    assert names.get("atom institution") == "faction"
    conn.close()


def test_important_empty_dossier_and_first_chapter_header(tmp_path: Path):
    rules = load_rules(RULES_DIR)
    conn = init_db(tmp_path / "corpus.sqlite")
    _ingest_txt(
        conn,
        tmp_path,
        "qtest",
        [("Chapter 1: One", ["He trained Azure Lotus Palm inside the courtyard garden."])],
        rules,
    )
    conn.execute(
        """
        INSERT INTO terms(novel_id, canonical_name, normalized_name, category, source, first_chapter, last_chapter, total_mentions)
        VALUES ((SELECT id FROM novels WHERE slug='qtest'), 'Ghost Art', 'ghost art', 'ability', 'manual', 1, 1, 0)
        """
    )
    conn.commit()
    empty = build_evidence_dossier(conn, "qtest", "Ghost Art")
    md = format_dossier_markdown(empty)
    assert "Ghost Art" in md
    assert "First Chapter:" in md
    conn.close()


def test_important_verify_percent_and_decimal_numeric_checks(tmp_path: Path):
    rules = load_rules(RULES_DIR)
    conn = init_db(tmp_path / "corpus.sqlite")
    _ingest_txt(
        conn,
        tmp_path,
        "vnum",
        [
            (
                "Chapter 1: Blood",
                [
                    "Undying Blood restores 50% vitality and increases speed by 1.5 times during battle.",
                    "Undying Blood also drains stamina after extended combat sessions.",
                ],
            )
        ],
        rules,
    )
    mine_novel(conn, "vnum", rules)
    card = {
        "novel": "vnum",
        "term": "Undying Blood",
        "category": "bloodline_pathway",
        "status": "grounded",
        "summary": "Restores 40% vitality.",
        "summary_citations": ["vnum:ch1:p0"],
        "effects": [
            {
                "text": "Restores 40% vitality and increases speed by 2.5 times.",
                "evidence_quote": "Undying Blood restores 50% vitality and increases speed by 1.5 times",
                "citations": ["vnum:ch1:p0"],
            }
        ],
        "costs_and_limits": [],
        "prerequisites": [],
        "first_chapter": 1,
    }
    res = verify_card(conn, card)
    assert len(res.numeric_mismatches) >= 2
    assert res.needs_review is True
    conn.close()


def test_important_cli_verify_novel_report_and_batch_skips_stale(tmp_path: Path):
    rules = load_rules(RULES_DIR)
    db_path = tmp_path / "corpus.sqlite"
    conn = init_db(db_path)
    _ingest_txt(
        conn,
        tmp_path,
        "bt",
        [
            (
                "Chapter 1: Batch",
                [
                    "Azure Lotus Palm struck the stone pillar with great force during the morning test.",
                ],
            ),
            (
                "Chapter 2: Batch Two",
                [
                    "Azure Lotus Palm was known as an ancient martial technique across the valley.",
                ],
            ),
        ],
        rules,
    )
    mine_novel(conn, "bt", rules)
    out_dir = tmp_path / "out"
    exp = run_extraction_jobs(conn, "bt", backend="gemini-batch", out_dir=out_dir, limit=1)
    assert exp["exported"] == 1
    req_line = json.loads(Path(exp["batch_file"]).read_text(encoding="utf-8").splitlines()[0])
    req_key = req_line["key"]

    # Mark job stale (simulating re-ingest) and ensure import skips it
    conn.execute("UPDATE extraction_jobs SET status='stale' WHERE request_key=?", (req_key,))
    conn.commit()
    out_jsonl = tmp_path / "out.jsonl"
    out_jsonl.write_text(
        json.dumps({"key": req_key, "error": None, "response": {"candidates": []}}) + "\n",
        encoding="utf-8",
    )
    imp = import_gemini_batch(conn, out_jsonl, out_dir / "cards")
    assert imp["skipped"] == 1
    conn.close()

    # CLI verify --novel bt --report must succeed without requiring --card
    rc = cli_main(["--db", str(db_path), "--data-dir", str(out_dir), "verify", "--novel", "bt", "--report"])
    assert rc == 0
