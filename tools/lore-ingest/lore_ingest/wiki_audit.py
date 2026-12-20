from __future__ import annotations

import json
import re
import sqlite3
import time
import urllib.parse
import urllib.request
from pathlib import Path

from lore_ingest.db import validate_slug
from lore_ingest.ingest import search_fts
from lore_ingest.mine import normalize_term_key

_BAD_PREFIXES = ("category:", "file:", "template:", "user:", "blog:", "module:", "talk:", "help:")
_PAREN_SUFFIX_RE = re.compile(r"\s*\([^)]*\)\s*$")
_USER_AGENT = "lore-ingest-audit/0.1 (personal game design research)"


def _clean_wiki_title(raw_title: str) -> str | None:
    title = raw_title.strip()
    if not title or "/" in title:
        return None
    low = title.lower()
    if low.startswith(_BAD_PREFIXES) or "(disambiguation)" in low:
        return None
    cleaned = _PAREN_SUFFIX_RE.sub("", title).strip()
    if len(cleaned) < 2:
        return None
    return cleaned


def fetch_category_titles(
    api_url: str,
    categories: list[str] | tuple[str, ...],
    max_pages_per_category: int = 4,
    delay_seconds: float = 0.2,
    timeout: int = 15,
) -> list[str]:
    seen: set[str] = set()
    titles: list[str] = []

    for cat in categories:
        cm_continue: dict[str, str] = {}
        for _ in range(max_pages_per_category):
            params = {
                "action": "query",
                "list": "categorymembers",
                "cmtitle": cat if cat.startswith("Category:") else f"Category:{cat}",
                "cmlimit": "500",
                "cmtype": "page",
                "format": "json",
                **cm_continue,
            }
            url = f"{api_url}?{urllib.parse.urlencode(params)}"
            req = urllib.request.Request(url, headers={"User-Agent": _USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            for member in data.get("query", {}).get("categorymembers", []):
                cleaned = _clean_wiki_title(member.get("title", ""))
                if not cleaned:
                    continue
                norm = normalize_term_key(cleaned)
                if norm and norm not in seen:
                    seen.add(norm)
                    titles.append(cleaned)
            if "continue" not in data:
                break
            cm_continue = {
                k: str(v) for k, v in data["continue"].items() if k in ("cmcontinue", "continue")
            }
            if delay_seconds > 0:
                time.sleep(delay_seconds)
        if delay_seconds > 0:
            time.sleep(delay_seconds)

    return titles


def audit_against_wiki(
    conn: sqlite3.Connection,
    novel_slug: str,
    api_url: str,
    categories: list[str] | tuple[str, ...],
    write_seeds_path: Path | None = None,
    max_pages_per_category: int = 4,
    delay_seconds: float = 0.2,
    timeout: int = 15,
) -> dict:
    validate_slug(novel_slug)
    novel_row = conn.execute("SELECT id FROM novels WHERE slug = ?", (novel_slug,)).fetchone()
    if not novel_row:
        raise ValueError(f"Novel not found: {novel_slug}")
    novel_id = int(novel_row["id"])

    known_norms: set[str] = set()
    for row in conn.execute(
        "SELECT normalized_name, aliases_json FROM terms WHERE novel_id = ?", (novel_id,)
    ).fetchall():
        known_norms.add(row["normalized_name"])
        for alias in json.loads(row["aliases_json"]):
            known_norms.add(normalize_term_key(alias))

    wiki_titles = fetch_category_titles(
        api_url=api_url,
        categories=categories,
        max_pages_per_category=max_pages_per_category,
        delay_seconds=delay_seconds,
        timeout=timeout,
    )

    matched: list[str] = []
    recall_gap: list[str] = []
    translation_mismatch: list[str] = []

    for title in wiki_titles:
        norm = normalize_term_key(title)
        if norm in known_norms:
            matched.append(title)
            continue
        # Check exact phrase presence in FTS5 for this novel
        phrase_query = f'"{title.replace(chr(34), "")}"'
        hits = search_fts(conn, phrase_query, novel_slug=novel_slug, limit=1, raw=True)
        if hits:
            recall_gap.append(title)
        else:
            translation_mismatch.append(title)

    seeds_written = 0
    if write_seeds_path and recall_gap:
        sp = Path(write_seeds_path)
        sp.parent.mkdir(parents=True, exist_ok=True)
        existing_lines: list[str] = []
        existing_norms: set[str] = set()
        if sp.exists():
            for line in sp.read_text(encoding="utf-8").splitlines():
                stripped = line.strip()
                if stripped:
                    existing_lines.append(stripped)
                    existing_norms.add(normalize_term_key(stripped))
        for term in recall_gap:
            norm = normalize_term_key(term)
            if norm not in existing_norms:
                existing_lines.append(term)
                existing_norms.add(norm)
                seeds_written += 1
        sp.write_text("\n".join(existing_lines) + "\n", encoding="utf-8")

    return {
        "novel": novel_slug,
        "checked": len(wiki_titles),
        "matched_count": len(matched),
        "recall_gap_count": len(recall_gap),
        "translation_mismatch_count": len(translation_mismatch),
        "seeds_written": seeds_written,
        "matched": matched,
        "recall_gap": recall_gap,
        "translation_mismatch": translation_mismatch,
    }
