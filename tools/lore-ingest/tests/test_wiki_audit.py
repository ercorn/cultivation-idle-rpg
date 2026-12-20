import io
import json
from pathlib import Path
from unittest.mock import patch

from lore_ingest.db import init_db
from lore_ingest.ingest import ingest_file
from lore_ingest.mine import mine_novel
from lore_ingest.rules import load_rules
from lore_ingest.wiki_audit import audit_against_wiki

RULES_DIR = Path(__file__).resolve().parent.parent / "rules"
_FILLER = (
    "A gentle breeze moved across the courtyard garden as distant birds drifted over the bamboo hills "
    "and quiet lantern light shimmered against the damp stone path while the evening bells echoed softly "
    "through the tranquil village valley below the ridge line and clouds shifted overhead."
)


def test_wiki_audit_classifies_matched_recall_gap_and_mismatch(tmp_path: Path):
    conn = init_db(tmp_path / "corpus.sqlite")
    rules = load_rules(RULES_DIR)
    txt = tmp_path / "novel.txt"
    txt.write_text(
        "\n".join(
            [
                "Chapter 1: One",
                "He unleashed Azure Lotus Palm and briefly whispered Crimson Step while resting.",
                _FILLER,
                _FILLER,
                "Chapter 2: Two",
                "He practiced Azure Lotus Palm again under the quiet moonlit pavilion.",
                _FILLER,
                _FILLER,
            ]
        ),
        encoding="utf-8",
    )
    ingest_file(conn, txt, slug="demo", rules=rules)
    mine_novel(conn, "demo", rules)

    mock_payload = {
        "query": {
            "categorymembers": [
                {"title": "Azure Lotus Palm"},
                {"title": "Crimson Step (Ability)"},
                {"title": "Foundation Building"},
                {"title": "Azure Lotus Palm/Gallery"},
                {"title": "Category:Techniques"},
                {"title": "File:Palm.png"},
                {"title": "Template:Navbox"},
                {"title": "Spirit (disambiguation)"},
            ]
        }
    }

    def fake_urlopen(req, timeout=15):
        class FakeResp(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        return FakeResp(json.dumps(mock_payload).encode("utf-8"))

    seed_path = tmp_path / "seeds" / "demo.txt"
    seed_path.parent.mkdir(parents=True)
    seed_path.write_text("Existing Seed\n", encoding="utf-8")

    with patch("lore_ingest.wiki_audit.urllib.request.urlopen", side_effect=fake_urlopen):
        report = audit_against_wiki(
            conn,
            novel_slug="demo",
            api_url="https://example.invalid/api.php",
            categories=["Techniques"],
            write_seeds_path=seed_path,
            delay_seconds=0.0,
        )

    assert report["checked"] == 3
    assert "Azure Lotus Palm" in report["matched"]
    assert "Crimson Step" in report["recall_gap"]
    assert "Foundation Building" in report["translation_mismatch"]

    seeds = seed_path.read_text(encoding="utf-8").splitlines()
    assert "Existing Seed" in seeds
    assert "Crimson Step" in seeds
    assert "Foundation Building" not in seeds
    conn.close()
