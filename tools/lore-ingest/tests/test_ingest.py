from pathlib import Path

from ebooklib import epub

from lore_ingest.db import init_db
from lore_ingest.ingest import ingest_file, sanitize_fts_query, search_fts
from lore_ingest.rules import load_rules

RULES_DIR = Path(__file__).resolve().parent.parent / "rules"


def _make_sample_epub(path: Path) -> None:
    book = epub.EpubBook()
    book.set_identifier("synth-001")
    book.set_title("Synthetic Chronicle")
    book.set_language("en")

    # Frontmatter gallery item (should be classified 'frontmatter')
    c_front = epub.EpubHtml(title="Art Gallery", file_name="ch0.xhtml", lang="en")
    c_front.content = (
        "<html><head><title>Art Gallery</title></head>"
        "<body><h1>Art Gallery</h1><p>Illustrations here.</p></body></html>"
    )

    # Noisy chapter with script, style, aside, HTML comment, stray '--', nested div/p, and inline title
    c_ch1 = epub.EpubHtml(title="Chapter 1: Awakening", file_name="ch1.xhtml", lang="en")
    c_ch1.content = (
        "<html><head><title>Chapter 1: Awakening</title><style>.x{color:red}</style></head>"
        "<body>"
        "<script>alert('bad')</script>"
        "<aside epub:type='footnote'>Footnote ignored</aside>"
        "<!-- secret comment -->"
        "<div class='chapter-content'>"
        "<p>Translator: TestTeam Editor: TestEd</p>"
        "<p>Chapter 1: Awakening &ldquo;I must endure!&rdquo; Lin Feng muttered.</p>"
        "<p>He sat beside the spirit spring and breathed steadily through the long night until dawn broke over the misty valley floor and birds began to sing across the quiet peaks of the mountain range.</p>"
        "<p>Azure Lotus Palm pulsed within his meridians as the ambient energy flowed softly across the courtyard tiles and stirred the fallen leaves outside the wooden pavilion.</p>"
        "<p>--&gt;</p>"
        "<p>(End of this chapter)</p>"
        "</div>"
        "</body></html>"
    )

    # Monolithic XHTML with 2 internal chapter headings + <br><br> block
    c_mono = epub.EpubHtml(title="Combined", file_name="ch2.xhtml", lang="en")
    c_mono.content = (
        "<html><body>"
        "<h1>Chapter 2: Iron Body</h1>"
        "<div>First line of the iron body chapter describing how the cultivator tempered skin, muscles, and bones over many cold evenings beside the medicinal cauldron.<br/><br/>"
        "Second paragraph confirming that the iron body required rare herbs, steady breathing, and patience through severe physical pain until morning arrived cleanly.</div>"
        "<h2>Chapter 3: Sky Valley</h2>"
        "<p>In Sky Valley the winds shifted every hour and travelers carried lanterns to cross the foggy ravine before dusk settled around the ancient stone pillars of the trail.</p>"
        "<p>By the third watch, the disciple rested inside a dry cave and reviewed the morning notes etched carefully into a worn bamboo slip beside his small campfire.</p>"
        "</body></html>"
    )

    for item in (c_front, c_ch1, c_mono):
        book.add_item(item)
    book.spine = ["nav", c_front, c_ch1, c_mono]
    book.add_item(epub.EpubNcx())
    book.add_item(epub.EpubNav())
    epub.write_epub(str(path), book, {})


def test_ingest_txt_bom_smart_quotes_and_safe_fts_search(tmp_path: Path):
    conn = init_db(tmp_path / "corpus.sqlite")
    rules = load_rules(RULES_DIR)
    txt = tmp_path / "sample.txt"
    content = (
        "Chapter 1: Sequence 9: Seer\r\n"
        "The young scholar whispered, \u201cChapter 99 says the sky will fall.\u201d\r\n"
        "He studied the Sequence 9: Seer formula by candlelight until he understood the\u200b subtle balance of the potion.\r\n"
        "\r\n"
        "Chapter 2: Half-Step\r\n"
        "She reached the half-step peak and smiled softly\u00a0while closing her notebook.\r\n"
    )
    txt.write_bytes(content.encode("utf-8-sig"))

    res = ingest_file(conn, txt, slug="synth", rules=rules)
    assert res.skipped is False
    assert res.chapter_count == 2  # Dialogue "Chapter 99" must NOT split!

    p0 = conn.execute(
        "SELECT citation_id, text, text_sha256 FROM paragraphs WHERE citation_id = 'synth:ch1:p0'"
    ).fetchone()
    assert p0 is not None
    assert "'" not in p0["text"] or '"' in p0["text"]
    assert "\u200b" not in p0["text"]
    assert len(p0["text_sha256"]) == 16

    assert "Sequence" in sanitize_fts_query("Sequence 9: Seer")
    hits_seq = search_fts(conn, "Sequence 9: Seer", novel_slug="synth")
    assert len(hits_seq) == 1
    assert hits_seq[0]["citation_id"] == "synth:ch1:p1"

    hits_half = search_fts(conn, "half-step", novel_slug="synth")
    assert len(hits_half) == 1
    assert hits_half[0]["citation_id"] == "synth:ch2:p0"
    conn.close()


def test_ingest_idempotent_replace_marks_jobs_stale_and_fts_integrity(tmp_path: Path):
    conn = init_db(tmp_path / "corpus.sqlite")
    rules = load_rules(RULES_DIR)
    txt = tmp_path / "book.txt"
    txt.write_text("Chapter 1: Dragon\nThe ancient dragon slept beneath the ridge.\n", encoding="utf-8")

    r1 = ingest_file(conn, txt, slug="bk", rules=rules)
    assert r1.skipped is False
    r2 = ingest_file(conn, txt, slug="bk", rules=rules)
    assert r2.skipped is True

    novel_id = conn.execute("SELECT id FROM novels WHERE slug='bk'").fetchone()[0]
    conn.execute(
        """
        INSERT INTO extraction_jobs(novel_id, target_type, target_key, backend, status, updated_at)
        VALUES (?, 'term', 'ancient dragon', 'export-only', 'done', '2026-12-19T00:00:00Z')
        """,
        (novel_id,),
    )
    conn.commit()

    # Modify source file and re-ingest
    txt.write_text("Chapter 1: Phoenix\nThe crimson phoenix rose above the ash.\n", encoding="utf-8")
    r3 = ingest_file(conn, txt, slug="bk", rules=rules)
    assert r3.skipped is False

    assert search_fts(conn, "dragon", novel_slug="bk") == []
    assert len(search_fts(conn, "phoenix", novel_slug="bk")) == 1

    # Job row should be marked stale rather than silently deleted
    job = conn.execute(
        "SELECT status FROM extraction_jobs WHERE target_key='ancient dragon'"
    ).fetchone()
    assert job is not None
    assert job["status"] == "stale"

    # FTS5 external-content integrity check must pass
    conn.execute("INSERT INTO paragraphs_fts(paragraphs_fts) VALUES('integrity-check')")
    conn.close()


def test_ingest_noisy_epub_spine_order_and_leaf_blocks(tmp_path: Path):
    conn = init_db(tmp_path / "corpus.sqlite")
    rules = load_rules(RULES_DIR)
    epub_path = tmp_path / "synthetic.epub"
    _make_sample_epub(epub_path)

    res = ingest_file(conn, epub_path, slug="ep", rules=rules)
    assert res.skipped is False

    kinds = [
        (r["chapter_num"], r["chapter_kind"], r["raw_title"])
        for r in conn.execute(
            "SELECT chapter_num, chapter_kind, raw_title FROM chapters ORDER BY chapter_num"
        ).fetchall()
    ]
    assert kinds[0][1] == "frontmatter"
    assert any("Awakening" in k[2] for k in kinds)
    # Monolithic ch2.xhtml should split into Iron Body + Sky Valley
    assert any("Iron Body" in k[2] for k in kinds)
    assert any("Sky Valley" in k[2] for k in kinds)

    all_text = "\n".join(
        r[0] for r in conn.execute("SELECT text FROM paragraphs").fetchall()
    )
    assert "alert(" not in all_text
    assert "Footnote ignored" not in all_text
    assert "Translator:" not in all_text
    assert "End of this chapter" not in all_text
    assert "-->" not in all_text
    # Inline chapter title paragraph 0 must be preserved
    assert "I must endure!" in all_text
    # No duplicate extraction from <div><p>
    assert all_text.count("Azure Lotus Palm pulsed") == 1
    conn.execute("INSERT INTO paragraphs_fts(paragraphs_fts) VALUES('integrity-check')")
    conn.close()
