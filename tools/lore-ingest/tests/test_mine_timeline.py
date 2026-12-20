import json
from pathlib import Path

from lore_ingest.db import init_db
from lore_ingest.ingest import ingest_file
from lore_ingest.mine import mine_novel
from lore_ingest.rules import load_rules
from lore_ingest.timeline import build_timeline

RULES_DIR = Path(__file__).resolve().parent.parent / "rules"


_FILLER = (
    "A gentle breeze moved across the courtyard garden as distant birds drifted over the bamboo hills "
    "and quiet lantern light shimmered against the damp stone path while the evening bells echoed softly "
    "through the tranquil village valley below the ridge line and clouds shifted overhead."
)


def _write_and_ingest(tmp_path: Path, slug: str, chapters: list[tuple[str, list[str]]]):
    lines: list[str] = []
    for title, paras in chapters:
        lines.append(title)
        lines.extend(paras)
        lines.append(_FILLER)
        lines.append(_FILLER)
        lines.append("")
    txt = tmp_path / f"{slug}.txt"
    txt.write_text("\n".join(lines), encoding="utf-8")
    conn = init_db(tmp_path / f"{slug}.sqlite")
    rules = load_rules(RULES_DIR)
    ingest_file(conn, txt, slug=slug, rules=rules)
    return conn, rules


def test_mine_grammar_stopwords_and_sentence_scoped_roles(tmp_path: Path):
    chapters = [
        (
            "Chapter 1: Opening",
            [
                "The disciple practiced Foundation Establishment every dawn while listening to the quiet wind across the bamboo ridge and waiting for his companion to arrive with breakfast.",
                "After lunch he read the Nine Transformations of the True Spirit inside the dusty pavilion and activated the A.I. Chip to measure his heartbeat cleanly.",
                "He cast a glance at the sky and shouted BOOM! while testing Sequence 9: Seer notes he had carefully copied down earlier.",
            ],
        ),
        (
            "Chapter 2: Trials",
            [
                "The disciple unleashed Azure Lotus Palm against the stone dummy and suffered terrible backlash from his meridians until he collapsed onto the grass.",
                "He later studied Nine Transformations of the True Spirit again, relying on the A.I. Chip to track Sequence 9: Seer patterns inside the cavern.",
                "Foundation Establishment remained his primary goal as he calmly brewed tea and wrote reflections in his worn journal.",
            ],
        ),
        (
            "Chapter 3: Advancement",
            [
                "The disciple mastered Azure Lotus Palm, known as a fierce strike technique, and finally broke through to Foundation Establishment under the twilight sky.",
                "Using the A.I. Chip he checked his breathing and compared notes on Sequence 9: Seer before returning to his quiet room.",
            ],
        ),
    ]
    conn, rules = _write_and_ingest(tmp_path, "synth1", chapters)
    res = mine_novel(conn, "synth1", rules)
    assert res.terms_count > 0
    assert res.occurrences_count > 0

    term_rows = {
        r["canonical_name"]: dict(r)
        for r in conn.execute("SELECT * FROM terms").fetchall()
    }
    lower_names = {k.lower() for k in term_rows}
    assert "the" not in lower_names
    assert "after" not in lower_names
    assert "boom" not in lower_names

    assert any("azure lotus palm" == n for n in lower_names)
    assert any("foundation establishment" == n for n in lower_names)
    assert any("nine transformations of the true spirit" == n for n in lower_names)
    assert any("a.i. chip" == n for n in lower_names)
    assert any("sequence 9: seer" == n for n in lower_names)

    # Check sentence-scoped roles on Azure Lotus Palm
    palm = conn.execute(
        "SELECT id, category FROM terms WHERE normalized_name = 'azure lotus palm'"
    ).fetchone()
    assert palm["category"] == "ability"
    roles_all: set[str] = set()
    for r in conn.execute(
        "SELECT roles_json FROM occurrences WHERE term_id = ?", (palm["id"],)
    ).fetchall():
        roles_all.update(json.loads(r["roles_json"]))
    assert "combat" in roles_all
    assert "cost_limit" in roles_all
    assert "definition_cue" in roles_all

    # Check "Foundation Establishment" does NOT self-tag breakthrough on ch1 calm sentence
    fe = conn.execute(
        "SELECT id FROM terms WHERE normalized_name = 'foundation establishment'"
    ).fetchone()
    fe_ch1_roles = conn.execute(
        "SELECT roles_json FROM occurrences WHERE term_id = ? AND chapter_num = 1",
        (fe["id"],),
    ).fetchone()
    assert fe_ch1_roles is not None
    assert "breakthrough" not in json.loads(fe_ch1_roles["roles_json"])
    conn.close()


def test_mine_word_boundaries_case_sensitivity_and_safe_aliases(tmp_path: Path):
    chapters = [
        (
            "Chapter 1: Words",
            [
                "The Earth shook beneath the Hexagon tower while equipment scattered across the stone yard and a quiet breeze moved the dust along the wall.",
                "He studied the Magus path and picked a Lotus near the pond before reciting the First Hex and preparing the Eighth Demon Sealing Hex carefully.",
                "The young seer looked at the cards while the Seer potion shimmered inside the glass vial on the oak table.",
            ],
        ),
        (
            "Chapter 2: Repeats",
            [
                "Again the Magus bowed near the Lotus beside the Hexagon wall while fixing his equipment on Earth during the storm.",
                "He compared the First Hex against the Eighth Demon Sealing Hex and drank the Eighth Hex variation only in his notes while reading about the Seer.",
            ],
        ),
    ]
    conn, _ = _write_and_ingest(tmp_path, "synth2", chapters)

    seed_file = tmp_path / "seed.txt"
    seed_file.write_text(
        "\n".join(
            [
                "Art",
                "Hex",
                "Qi",
                "Magus",
                "Lotus",
                "Seer",
                "First Hex",
                "Eighth Hex",
                "Eighth Demon Sealing Hex",
            ]
        ),
        encoding="utf-8",
    )
    curated_file = tmp_path / "curated.json"
    curated_file.write_text(
        json.dumps(
            {
                "aliases": {"Eighth Hex": "Eighth Demon Sealing Hex"},
                "manual_terms": [
                    {"canonical_name": "Ancient Secret Lamp", "category": "item_pill"}
                ],
                "blocklist": [],
            }
        ),
        encoding="utf-8",
    )
    rules = load_rules(RULES_DIR, curated_path=curated_file)
    mine_novel(conn, "synth2", rules, seed_file=seed_file, curated_file=curated_file)

    rows = {
        r["normalized_name"]: dict(r)
        for r in conn.execute("SELECT * FROM terms").fetchall()
    }
    # Zero substring false positives: Art/Earth, Hex/Hexagon, Qi/equipment
    assert rows["art"]["total_mentions"] == 0 if "art" in rows else True
    assert rows["hex"]["total_mentions"] == 0 if "hex" in rows else True
    assert rows["qi"]["total_mentions"] == 0 if "qi" in rows else True

    # Plural safety: Magus & Lotus kept intact
    assert "magus" in rows
    assert "magu" not in rows
    assert "lotus" in rows
    assert "lotu" not in rows

    # First Hex and Eighth Demon Sealing Hex stay separate
    assert "first hex" in rows
    assert "eighth demon sealing hex" in rows
    assert rows["first hex"]["total_mentions"] == 2
    # 2x "Eighth Demon Sealing Hex" + 1x aliased "Eighth Hex" = 3 (no overlap double-count!)
    assert rows["eighth demon sealing hex"]["total_mentions"] == 3

    # Case-sensitive single-word Seer ignores lowercase "seer"
    assert rows["seer"]["total_mentions"] == 2

    # Curated manual term survives re-mining
    assert "ancient secret lamp" in rows
    mine_novel(conn, "synth2", rules, seed_file=seed_file, curated_file=curated_file)
    assert conn.execute(
        "SELECT 1 FROM terms WHERE normalized_name = 'ancient secret lamp'"
    ).fetchone() is not None
    conn.close()


def test_build_timeline_sliding_window_and_parallel_tracks(tmp_path: Path):
    chapters = [
        (
            "Chapter 1: Dawn",
            ["He entered Qi Condensation Realm and practiced steadily in the morning courtyard while studying basic breathing techniques and copying scrolls."],
        ),
        (
            "Chapter 2: Noon",
            ["He stabilized Qi Condensation Realm while refining Qi Condensation Realm qi veins and reading notes about the old sects across the valley."],
        ),
        (
            "Chapter 3: Dusk",
            ["At dusk he prepared to leave Qi Condensation Realm behind after gathering herbs for two whole weeks across the misty eastern hills."],
        ),
        (
            "Chapter 4: Breakthrough",
            ["He broke through to Foundation Establishment Realm under heavy clouds while stabilizing his spirit sea inside the quiet stone chamber."],
        ),
        (
            "Chapter 5: Consolidation",
            ["Now at Foundation Establishment Realm he toured the academy and taught Foundation Establishment Realm basics to new outer disciples."],
        ),
        (
            "Chapter 6: Peak",
            ["He polished Foundation Establishment Realm further and prepared for future tribulations in the northern mountain range with steady resolve."],
        ),
    ]
    conn, rules = _write_and_ingest(tmp_path, "tl", chapters)
    mine_novel(conn, "tl", rules)

    windows = build_timeline(conn, "tl", category="realm", bin_size=2)
    assert len(windows) >= 3
    assert windows[0]["dominant_term"].lower() == "qi condensation realm"
    assert windows[-1]["dominant_term"].lower() == "foundation establishment realm"
    assert any(w["inflection"] for w in windows)
    conn.close()
