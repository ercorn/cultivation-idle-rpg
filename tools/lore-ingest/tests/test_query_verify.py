import io
import json
from pathlib import Path
from unittest.mock import patch

from lore_ingest.db import init_db
from lore_ingest.extract import import_gemini_batch, run_extraction_jobs
from lore_ingest.ingest import ingest_file
from lore_ingest.mine import mine_novel
from lore_ingest.query import build_evidence_dossier, get_passage
from lore_ingest.rules import load_rules
from lore_ingest.verify import verify_card

RULES_DIR = Path(__file__).resolve().parent.parent / "rules"
_FILLER = (
    "A gentle breeze moved across the courtyard garden as distant birds drifted over the bamboo hills "
    "and quiet lantern light shimmered against the damp stone path while the evening bells echoed softly "
    "through the tranquil village valley below the ridge line and clouds shifted overhead."
)


def _setup_corpus(tmp_path: Path):
    chapters = [
        (
            "Chapter 1: Intro",
            [
                "Opening scene before the ability is introduced.",
                "Azure Lotus Palm is known as a fierce martial art with 9 layers that drains stamina rapidly.",
                "He rested briefly after reading the manual.",
                "Azure Lotus Palm unleashed a sharp gust of wind against the courtyard stone.",
                _FILLER,
                _FILLER,
            ],
        ),
        (
            "Chapter 2: Evolution",
            [
                "Much later he discovered Azure Lotus Palm actually causes severe backlash when pushed past 9 layers.",
                "He carefully wrote down the weakness in his journal.",
                "This unrelated sentence only mentions a distant realm and nothing else.",
                _FILLER,
                _FILLER,
            ],
        ),
    ]
    lines: list[str] = []
    for title, paras in chapters:
        lines.append(title)
        lines.extend(paras)
        lines.append("")
    txt = tmp_path / "synth.txt"
    txt.write_text("\n".join(lines), encoding="utf-8")

    conn = init_db(tmp_path / "corpus.sqlite")
    rules = load_rules(RULES_DIR)
    ingest_file(conn, txt, slug="synth", rules=rules)
    mine_novel(conn, "synth", rules)
    return conn


def test_dossier_merges_windows_respects_token_budget_and_emits_coverage(tmp_path: Path):
    conn = _setup_corpus(tmp_path)
    dossier = build_evidence_dossier(
        conn,
        "synth",
        "Azure Lotus Palm",
        roles=["definition_cue", "combat", "cost_limit"],
        context=1,
        limit=6,
        max_tokens=1800,
    )
    assert dossier["novel"] == "synth"
    assert dossier["term"] == "Azure Lotus Palm"
    assert dossier["coverage"]["total_mentions"] == 3
    assert dossier["coverage"]["chapters_spanned"] == [1, 2]
    assert len(dossier["alias_map"]) > 0
    assert all(k.startswith("E") for k in dossier["alias_map"])
    assert len(dossier["dossier_sha256"]) == 16

    # Overlapping +-1 windows in ch1 (p1 and p3 share p2) must merge without duplicating p2
    all_cits = [p["citation_id"] for p in dossier["passages"]]
    assert len(all_cits) == len(set(all_cits))

    # Passage window lookup works
    win = get_passage(conn, "synth:ch1:p1", window=1)
    assert [p["citation_id"] for p in win] == ["synth:ch1:p0", "synth:ch1:p1", "synth:ch1:p2"]
    conn.close()


def test_export_only_and_ollama_mock_round_trip(tmp_path: Path):
    conn = _setup_corpus(tmp_path)
    out_dir = tmp_path / "out"

    # export-only twice is idempotent/resumable
    r1 = run_extraction_jobs(
        conn, "synth", backend="export-only", out_dir=out_dir, category="ability", limit=5
    )
    assert r1["processed"] >= 1
    r2 = run_extraction_jobs(
        conn, "synth", backend="export-only", out_dir=out_dir, category="ability", limit=5
    )
    assert r2["processed"] == 0
    assert r2["skipped"] >= 1

    # Mock Ollama returning valid LoreCard using opaque [E1] alias
    captured_payload: dict = {}

    def fake_urlopen(req, timeout=180):
        nonlocal captured_payload
        captured_payload = json.loads(req.data.decode("utf-8"))
        fake_card = {
            "novel": "synth",
            "term": "Azure Lotus Palm",
            "category": "ability",
            "status": "grounded",
            "summary": "A fierce martial art with 9 layers.",
            "summary_citations": ["E1"],
            "effects": [
                {
                    "text": "Has 9 layers and is known as a fierce martial art.",
                    "evidence_quote": "Azure Lotus Palm is known as a fierce martial art with 9 layers",
                    "citations": ["E1"],
                }
            ],
            "costs_and_limits": [
                {
                    "text": "Drains stamina rapidly.",
                    "evidence_quote": "drains stamina rapidly",
                    "citations": ["E1"],
                }
            ],
            "prerequisites": [],
            "first_chapter": 1,
        }
        body = json.dumps(
            {
                "response": json.dumps(fake_card),
                "done_reason": "stop",
                "prompt_eval_count": 320,
                "eval_count": 140,
            }
        ).encode("utf-8")

        class FakeResp(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        return FakeResp(body)

    with patch("lore_ingest.extract.urllib.request.urlopen", side_effect=fake_urlopen):
        res = run_extraction_jobs(
            conn, "synth", backend="ollama", out_dir=out_dir, category="ability", limit=1
        )
    assert res["processed"] == 1
    assert captured_payload["stream"] is False
    assert captured_payload["options"]["num_ctx"] == 4096
    assert isinstance(captured_payload["format"], dict)
    job = conn.execute(
        "SELECT status, card_path FROM extraction_jobs WHERE backend='ollama' LIMIT 1"
    ).fetchone()
    assert job["status"] == "done"
    assert Path(job["card_path"]).exists()
    conn.close()


def test_gemini_batch_export_and_import_round_trip(tmp_path: Path):
    conn = _setup_corpus(tmp_path)
    out_dir = tmp_path / "batch"
    exp = run_extraction_jobs(
        conn, "synth", backend="gemini-batch", out_dir=out_dir, category="ability", limit=1
    )
    assert exp["exported"] == 1
    jsonl_in = Path(exp["batch_file"])
    assert jsonl_in.exists()
    req_line = json.loads(jsonl_in.read_text(encoding="utf-8").splitlines()[0])
    req_key = req_line["key"]

    job = conn.execute(
        "SELECT status FROM extraction_jobs WHERE request_key = ?", (req_key,)
    ).fetchone()
    assert job["status"] == "exported"

    # Write output JSONL with valid card response
    card_payload = {
        "novel": "synth",
        "term": "Azure Lotus Palm",
        "category": "ability",
        "status": "grounded",
        "summary": "A fierce martial art with 9 layers.",
        "summary_citations": ["E1"],
        "effects": [
            {
                "text": "Fierce martial art with 9 layers.",
                "evidence_quote": "Azure Lotus Palm is known as a fierce martial art with 9 layers",
                "citations": ["E1"],
            }
        ],
        "costs_and_limits": [],
        "prerequisites": [],
        "first_chapter": 1,
    }
    jsonl_out = out_dir / "batch_output.jsonl"
    jsonl_out.write_text(
        json.dumps(
            {
                "key": req_key,
                "response": {
                    "candidates": [
                        {
                            "finishReason": "STOP",
                            "content": {"parts": [{"text": json.dumps(card_payload)}]},
                        }
                    ],
                    "usageMetadata": {"promptTokenCount": 300, "candidatesTokenCount": 120},
                },
            }
        )
        + "\n"
        + json.dumps({"key": "unknown-key", "error": {"message": "ignored"}})
        + "\n",
        encoding="utf-8",
    )

    imp = import_gemini_batch(conn, jsonl_out, out_dir / "cards")
    assert imp["imported"] == 1
    assert imp["failed"] == 1  # unknown-key line properly counted as failed
    # Idempotent re-import
    imp2 = import_gemini_batch(conn, jsonl_out, out_dir / "cards")
    assert imp2["skipped"] == 1
    conn.close()


def test_verify_card_strict_provenance_checks(tmp_path: Path):
    conn = _setup_corpus(tmp_path)
    supplied = {"synth:ch1:p1", "synth:ch2:p0"}

    valid_card = {
        "novel": "synth",
        "term": "Azure Lotus Palm",
        "category": "ability",
        "status": "grounded",
        "summary": "A fierce martial art with 9 layers.",
        "summary_citations": ["synth:ch1:p1"],
        "effects": [
            {
                "text": "Fierce martial art with 9 layers.",
                "evidence_quote": "Azure Lotus Palm is known as a fierce martial art with 9 layers",
                "citations": ["synth:ch1:p1"],
            }
        ],
        "costs_and_limits": [
            {
                "text": "Causes severe backlash past 9 layers.",
                "evidence_quote": "causes severe backlash when pushed past 9 layers",
                "citations": ["synth:ch2:p0"],
            }
        ],
        "prerequisites": [],
        "first_chapter": 1,
    }
    res_ok = verify_card(conn, valid_card, supplied_citations=supplied)
    assert res_ok.valid is True
    assert res_ok.needs_review is False

    # Missing citation
    bad_missing = json.loads(json.dumps(valid_card))
    bad_missing["effects"][0]["citations"] = ["synth:ch99:p0"]
    res_missing = verify_card(conn, bad_missing, supplied_citations=supplied)
    assert res_missing.valid is False
    assert "synth:ch99:p0" in res_missing.missing_citations

    # Unrelated paragraph sharing only generic word "realm" (no FTS-token bypass!)
    bad_unrel = json.loads(json.dumps(valid_card))
    bad_unrel["effects"][0]["citations"] = ["synth:ch2:p2"]
    bad_unrel["effects"][0]["evidence_quote"] = "only mentions a distant realm"
    res_unrel = verify_card(conn, bad_unrel, supplied_citations={"synth:ch1:p1", "synth:ch2:p0", "synth:ch2:p2"})
    assert res_unrel.valid is False
    assert "synth:ch2:p2" in res_unrel.ungrounded_citations

    # Numeric mismatch (10 layers vs 9 layers)
    bad_num = json.loads(json.dumps(valid_card))
    bad_num["effects"][0]["text"] = "Fierce martial art with 10 layers."
    res_num = verify_card(conn, bad_num, supplied_citations=supplied)
    assert len(res_num.numeric_mismatches) > 0
    assert res_num.needs_review is True

    # Out-of-dossier citation
    bad_oos = json.loads(json.dumps(valid_card))
    bad_oos["effects"][0]["citations"] = ["synth:ch1:p3"]
    res_oos = verify_card(conn, bad_oos, supplied_citations={"synth:ch1:p1", "synth:ch2:p0"})
    assert res_oos.valid is False
    assert res_oos.needs_review is True

    # Paraphrased / missing evidence_quote
    bad_quote = json.loads(json.dumps(valid_card))
    bad_quote["effects"][0]["evidence_quote"] = "this sentence does not appear verbatim anywhere"
    res_quote = verify_card(conn, bad_quote, supplied_citations=supplied)
    assert res_quote.valid is False
    conn.close()
