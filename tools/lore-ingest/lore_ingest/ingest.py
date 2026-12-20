from __future__ import annotations

import hashlib
import os
import re
import sqlite3
import unicodedata
import warnings
import zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote
from xml.etree import ElementTree as ET

from bs4 import BeautifulSoup, Comment, Tag, XMLParsedAsHTMLWarning

warnings.filterwarnings("ignore", category=XMLParsedAsHTMLWarning)

from lore_ingest.db import validate_slug
from lore_ingest.rules import RulePack

_ZERO_WIDTH_RE = re.compile(r"[\u200b\u200c\u200d\ufeff]")
_WS_RE = re.compile(r"[ \t\f\v]+")
_CHAPTER_HEADING_RE = re.compile(
    r"^(?:#+\s*)?(?:(?:Book|Volume|Vol\.)\s+(\d+)\s*[,:\-—]?\s*)?"
    r"(?:(Prologue|Epilogue|Interlude|Side\s+Story|Extra|Appendix|Other\s+Tales?)\b.*|"
    r"(?:Chapter|Ch\.)\s*(\d+(?:\.\d+)?)\b.*|"
    r"AGM\s+(\d+)\b.*)",
    re.IGNORECASE,
)
_FRONTMATTER_RE = re.compile(
    r"^(?:art\s+gallery|glossary|table\s+of\s+contents|toc|cover|copyright|synopsis|about\s+the\s+author)\b",
    re.IGNORECASE,
)
_NOTE_RE = re.compile(
    r"^(?:dear\s+fellow\s+daoists|author(?:'s)?\s+note|afterword|announcement|notice|hiatus)\b",
    re.IGNORECASE,
)
_BLOCK_TAGS = frozenset({"p", "div", "li", "blockquote", "h1", "h2", "h3", "h4", "section", "article"})


@dataclass(frozen=True)
class IngestResult:
    novel_slug: str
    skipped: bool
    chapter_count: int
    main_chapter_count: int
    paragraph_count: int
    word_count: int


@dataclass
class _RawChapter:
    title: str
    volume_num: int | None
    source_chapter_num: str | None
    chapter_kind: str
    paragraphs: list[str]


def normalize_text(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = _ZERO_WIDTH_RE.sub("", text)
    text = text.replace("\u00a0", " ").replace("\u3000", " ")
    text = (
        text.replace("\u2018", "'")
        .replace("\u2019", "'")
        .replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\u2013", "-")
        .replace("\u2014", " — ")
    )
    text = _WS_RE.sub(" ", text).strip()
    return text


def _short_sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def _file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def _is_boilerplate(line: str, rules: RulePack | None) -> bool:
    if not line:
        return True
    if line in ("-->", "--", "……"):
        return True
    if rules:
        for pat in rules.boilerplate_patterns:
            if pat.search(line):
                return True
    return False


def _classify_chapter(title: str, paragraphs: list[str]) -> tuple[str, int | None, str | None]:
    clean_title = title.strip()
    word_count = sum(len(p.split()) for p in paragraphs)
    if _FRONTMATTER_RE.search(clean_title):
        return "frontmatter", None, None
    if _NOTE_RE.search(clean_title):
        return "note", None, None

    m = _CHAPTER_HEADING_RE.match(clean_title)
    vol = int(m.group(1)) if m and m.group(1) else None
    src_num = (m.group(3) or m.group(4)) if m else None
    special = m.group(2).lower() if m and m.group(2) else None

    if special:
        if "prologue" in special:
            kind = "prologue"
        elif any(k in special for k in ("extra", "side", "other", "appendix", "epilogue")):
            kind = "extra"
        else:
            kind = "main"
    elif word_count < 80:
        kind = "stub"
    else:
        kind = "main"
    return kind, vol, src_num


def _split_br_text(tag: Tag) -> list[str]:
    parts: list[str] = []
    buf: list[str] = []
    for child in tag.children:
        if isinstance(child, Tag) and child.name == "br":
            joined = normalize_text("".join(buf))
            if joined:
                parts.append(joined)
            buf.clear()
        elif isinstance(child, Comment):
            continue
        elif isinstance(child, Tag):
            buf.append(child.get_text(" "))
        else:
            buf.append(str(child))
    joined = normalize_text("".join(buf))
    if joined:
        parts.append(joined)
    return parts


def _extract_leaf_blocks(html: str, rules: RulePack | None) -> tuple[str, list[tuple[str, str]]]:
    """Return (doc_title, [(kind, text), ...]) where kind is 'heading' or 'para'."""
    soup = BeautifulSoup(html, "lxml")
    doc_title = ""
    for bad in soup.find_all(["script", "style", "nav", "head", "noscript", "svg", "aside"]):
        if bad.name == "head":
            title_tag = bad.find("title")
            doc_title = normalize_text(title_tag.get_text()) if title_tag else ""
            bad.decompose()
            continue
        bad.decompose()

    # Recover <title> if head wasn't present
    if not doc_title:
        m_title = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
        if m_title:
            doc_title = normalize_text(re.sub(r"<[^>]+>", "", m_title.group(1)))

    for comment in soup.find_all(string=lambda s: isinstance(s, Comment)):
        comment.extract()

    body = soup.body if soup.body else soup
    items: list[tuple[str, str]] = []

    def walk(node: Tag) -> None:
        for child in node.children:
            if not isinstance(child, Tag):
                continue
            name = child.name.lower() if child.name else ""
            if name in ("h1", "h2", "h3", "h4"):
                txt = normalize_text(child.get_text(""))
                if txt and not _is_boilerplate(txt, rules):
                    items.append(("heading", txt))
            elif name in ("p", "li", "blockquote"):
                if child.find("br"):
                    for part in _split_br_text(child):
                        if not _is_boilerplate(part, rules):
                            items.append(("para", part))
                else:
                    txt = normalize_text(child.get_text(""))
                    if txt and not _is_boilerplate(txt, rules):
                        items.append(("para", txt))
            elif name in ("div", "section", "article"):
                has_block_child = any(
                    isinstance(gc, Tag) and (gc.name or "").lower() in _BLOCK_TAGS
                    for gc in child.children
                )
                if has_block_child:
                    walk(child)
                else:
                    for part in _split_br_text(child):
                        if not _is_boilerplate(part, rules):
                            items.append(("para", part))
            else:
                walk(child)

    walk(body)
    return doc_title, items


def _parse_epub(file_path: Path, rules: RulePack | None) -> list[_RawChapter]:
    chapters: list[_RawChapter] = []
    with zipfile.ZipFile(file_path) as zf:
        container_xml = ET.fromstring(zf.read("META-INF/container.xml"))
        rootfile = container_xml.find(".//{*}rootfile")
        if rootfile is None:
            raise ValueError(f"EPUB missing rootfile in container.xml: {file_path}")
        opf_path = rootfile.attrib["full-path"]
        opf_dir = os.path.dirname(opf_path)
        opf = ET.fromstring(zf.read(opf_path))

        manifest: dict[str, tuple[str, str, str]] = {}
        for item in opf.findall(".//{*}manifest/{*}item"):
            manifest[item.attrib["id"]] = (
                item.attrib.get("href", ""),
                item.attrib.get("media-type", ""),
                item.attrib.get("properties", ""),
            )

        for itemref in opf.findall(".//{*}spine/{*}itemref"):
            if itemref.attrib.get("linear", "yes").lower() == "no":
                continue
            idref = itemref.attrib.get("idref", "")
            href, media_type, props = manifest.get(idref, ("", "", ""))
            if not href or "nav" in props.split() or "cover" in props.split():
                continue
            if media_type and media_type.lower() not in (
                "application/xhtml+xml",
                "text/html",
                "application/html+xml",
            ):
                continue
            clean_href = unquote(href.split("#", 1)[0])
            full_path = os.path.normpath(os.path.join(opf_dir, clean_href)).replace("\\", "/")
            try:
                raw_bytes = zf.read(full_path)
            except KeyError:
                continue
            html = raw_bytes.decode("utf-8", errors="replace")
            doc_title, blocks = _extract_leaf_blocks(html, rules)
            if not blocks:
                continue

            # Split monolithic XHTML if multiple chapter headings exist inside one file
            heading_indices = [
                i
                for i, (kind, txt) in enumerate(blocks)
                if kind == "heading" and _CHAPTER_HEADING_RE.match(txt)
            ]
            if len(heading_indices) >= 2:
                for pos, start_idx in enumerate(heading_indices):
                    end_idx = heading_indices[pos + 1] if pos + 1 < len(heading_indices) else len(blocks)
                    h_title = blocks[start_idx][1]
                    paras = [txt for k, txt in blocks[start_idx + 1 : end_idx] if k == "para"]
                    if paras:
                        ch_kind, vol, src_num = _classify_chapter(h_title, paras)
                        chapters.append(_RawChapter(h_title, vol, src_num, ch_kind, paras))
            else:
                heading_title = next((txt for k, txt in blocks if k == "heading"), "")
                title = heading_title or doc_title or Path(href).stem
                paras = [txt for k, txt in blocks if k == "para"]
                if not paras and heading_title:
                    continue
                if not paras:
                    continue
                ch_kind, vol, src_num = _classify_chapter(title, paras)
                chapters.append(_RawChapter(title, vol, src_num, ch_kind, paras))
    return chapters


def _parse_txt(file_path: Path, rules: RulePack | None) -> list[_RawChapter]:
    raw_bytes = file_path.read_bytes()
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw_bytes.decode("cp1252", errors="replace")

    text = text.replace("\r\n", "\n").replace("\r", "\n")
    chapters: list[_RawChapter] = []
    current_title = "Chapter 1"
    current_paras: list[str] = []
    saw_heading = False

    for raw_line in text.split("\n"):
        line = normalize_text(raw_line)
        if not line or _is_boilerplate(line, rules):
            continue
        # Never split on quoted dialogue starting with a quote
        is_quoted = line.startswith(('"', "'"))
        if not is_quoted and _CHAPTER_HEADING_RE.match(line):
            if current_paras:
                ch_kind, vol, src_num = _classify_chapter(current_title, current_paras)
                chapters.append(_RawChapter(current_title, vol, src_num, ch_kind, current_paras))
                current_paras = []
            current_title = line
            saw_heading = True
        else:
            current_paras.append(line)

    if current_paras:
        title = current_title if saw_heading else file_path.stem
        ch_kind, vol, src_num = _classify_chapter(title, current_paras)
        chapters.append(_RawChapter(title, vol, src_num, ch_kind, current_paras))
    return chapters


def sanitize_fts_query(query: str, raw: bool = False) -> str:
    cleaned = normalize_text(query)
    if not cleaned:
        return ""
    if raw:
        return cleaned
    # Split on whitespace and quote each token so ':', '-', '.', etc. never trigger FTS5 syntax errors
    tokens = [tok for tok in cleaned.split(" ") if tok]
    quoted = [f'"{tok.replace(chr(34), chr(34) * 2)}"' for tok in tokens]
    return " ".join(quoted)


def ingest_file(
    conn: sqlite3.Connection,
    file_path: Path,
    slug: str,
    rules: RulePack | None = None,
    title: str | None = None,
    author: str = "",
) -> IngestResult:
    slug = validate_slug(slug)
    file_path = Path(file_path)
    source_sha256 = _file_sha256(file_path)
    now_iso = datetime.now(timezone.utc).isoformat()

    existing = conn.execute(
        "SELECT id, source_sha256, chapter_count, word_count FROM novels WHERE slug = ?",
        (slug,),
    ).fetchone()
    if existing and existing["source_sha256"] == source_sha256:
        main_count = conn.execute(
            "SELECT COUNT(*) FROM chapters WHERE novel_id = ? AND chapter_kind IN ('main', 'prologue', 'extra')",
            (existing["id"],),
        ).fetchone()[0]
        para_count = conn.execute(
            "SELECT COUNT(*) FROM paragraphs WHERE novel_id = ?",
            (existing["id"],),
        ).fetchone()[0]
        return IngestResult(
            novel_slug=slug,
            skipped=True,
            chapter_count=existing["chapter_count"],
            main_chapter_count=main_count,
            paragraph_count=para_count,
            word_count=existing["word_count"],
        )

    suffix = file_path.suffix.lower()
    if suffix == ".epub":
        raw_chapters = _parse_epub(file_path, rules)
    elif suffix in (".txt", ".md"):
        raw_chapters = _parse_txt(file_path, rules)
    else:
        raise ValueError(f"Unsupported novel format: {file_path.suffix}")

    resolved_title = title or file_path.stem
    total_words = sum(len(p.split()) for ch in raw_chapters for p in ch.paragraphs)
    total_paras = sum(len(ch.paragraphs) for ch in raw_chapters)
    main_chapters = sum(
        1 for ch in raw_chapters if ch.chapter_kind in ("main", "prologue", "extra")
    )

    with conn:
        if existing:
            novel_id = existing["id"]
            conn.execute(
                """
                UPDATE novels
                SET title = ?, author = ?, source_file = ?, source_sha256 = ?,
                    chapter_count = ?, word_count = ?, ingested_at = ?
                WHERE id = ?
                """,
                (
                    resolved_title,
                    author,
                    str(file_path),
                    source_sha256,
                    len(raw_chapters),
                    total_words,
                    now_iso,
                    novel_id,
                ),
            )
            # Mark jobs stale (do not cascade-delete extraction_jobs)
            conn.execute(
                """
                UPDATE extraction_jobs
                SET status = 'stale', updated_at = ?
                WHERE novel_id = ? AND status IN ('pending', 'exported', 'running', 'done')
                """,
                (now_iso, novel_id),
            )
            # Deleting chapters cascades paragraphs -> fires paragraphs_ad FTS5 trigger cleanly
            conn.execute("DELETE FROM chapters WHERE novel_id = ?", (novel_id,))
            conn.execute("DELETE FROM terms WHERE novel_id = ?", (novel_id,))
        else:
            cur = conn.execute(
                """
                INSERT INTO novels(slug, title, author, source_file, source_sha256, chapter_count, word_count, ingested_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    slug,
                    resolved_title,
                    author,
                    str(file_path),
                    source_sha256,
                    len(raw_chapters),
                    total_words,
                    now_iso,
                ),
            )
            novel_id = int(cur.lastrowid)

        para_rows: list[tuple] = []
        for idx, ch in enumerate(raw_chapters, start=1):
            ch_words = sum(len(p.split()) for p in ch.paragraphs)
            cur = conn.execute(
                """
                INSERT INTO chapters(novel_id, chapter_num, volume_num, source_chapter_num, raw_title, chapter_kind, word_count)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (novel_id, idx, ch.volume_num, ch.source_chapter_num, ch.title, ch.chapter_kind, ch_words),
            )
            ch_id = int(cur.lastrowid)
            offset = 0
            for p_idx, p_text in enumerate(ch.paragraphs):
                c_start = offset
                c_end = offset + len(p_text)
                offset = c_end + 1
                citation_id = f"{slug}:ch{idx}:p{p_idx}"
                para_rows.append(
                    (
                        novel_id,
                        slug,
                        ch_id,
                        p_idx,
                        citation_id,
                        p_text,
                        _short_sha256(p_text),
                        c_start,
                        c_end,
                    )
                )

        conn.executemany(
            """
            INSERT INTO paragraphs(
              novel_id, novel_slug, chapter_id, para_idx, citation_id,
              text, text_sha256, char_start, char_end
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            para_rows,
        )

    return IngestResult(
        novel_slug=slug,
        skipped=False,
        chapter_count=len(raw_chapters),
        main_chapter_count=main_chapters,
        paragraph_count=total_paras,
        word_count=total_words,
    )


def search_fts(
    conn: sqlite3.Connection,
    query: str,
    novel_slug: str | None = None,
    limit: int = 20,
    raw: bool = False,
) -> list[dict]:
    sanitized = sanitize_fts_query(query, raw=raw)
    if not sanitized:
        return []
    if novel_slug:
        validate_slug(novel_slug)
        match_expr = f'novel_slug:"{novel_slug}" AND text:({sanitized})'
        rows = conn.execute(
            """
            SELECT p.citation_id, p.novel_slug, c.chapter_num, p.para_idx, p.text
            FROM paragraphs_fts f
            JOIN paragraphs p ON p.id = f.rowid
            JOIN chapters c ON c.id = p.chapter_id
            WHERE paragraphs_fts MATCH ? AND p.novel_slug = ?
            ORDER BY f.rank
            LIMIT ?
            """,
            (match_expr, novel_slug, limit),
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT p.citation_id, p.novel_slug, c.chapter_num, p.para_idx, p.text
            FROM paragraphs_fts f
            JOIN paragraphs p ON p.id = f.rowid
            JOIN chapters c ON c.id = p.chapter_id
            WHERE paragraphs_fts MATCH ?
            ORDER BY f.rank
            LIMIT ?
            """,
            (sanitized, limit),
        ).fetchall()
    return [dict(row) for row in rows]
