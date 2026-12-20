from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from collections import Counter, defaultdict

from lore_ingest.db import validate_slug
from lore_ingest.mine import normalize_term_key

_NUM_UNIT_RE = re.compile(
    r"\b(\d+%?)\s+(layers?|pillars?|stages?|sequences?|ranks?|levels?|circles?|years?|volumes?)\b",
    re.IGNORECASE,
)


def _approx_tokens(text: str) -> int:
    return max(1, (len(text) + 3) // 4)


def _jaccard_tokens(a: str, b: str) -> float:
    sa = {w for w in a.lower().split() if len(w) > 3}
    sb = {w for w in b.lower().split() if len(w) > 3}
    if not sa or not sb:
        return 0.0
    return len(sa & sb) / len(sa | sb)


def _find_term_row(conn: sqlite3.Connection, novel_slug: str, term_name: str) -> sqlite3.Row:
    norm = normalize_term_key(term_name)
    row = conn.execute(
        """
        SELECT t.*, n.slug AS novel_slug
        FROM terms t
        JOIN novels n ON n.id = t.novel_id
        WHERE n.slug = ? AND t.normalized_name = ?
        """,
        (novel_slug, norm),
    ).fetchone()
    if row:
        return row
    # Alias lookup fallback
    candidates = conn.execute(
        """
        SELECT t.*, n.slug AS novel_slug
        FROM terms t
        JOIN novels n ON n.id = t.novel_id
        WHERE n.slug = ?
        """,
        (novel_slug,),
    ).fetchall()
    for c in candidates:
        aliases = [normalize_term_key(a) for a in json.loads(c["aliases_json"])]
        if norm in aliases:
            return c
    raise ValueError(f"Term {term_name!r} not found in novel {novel_slug!r}")


def get_passage(
    conn: sqlite3.Connection,
    citation_id: str,
    window: int = 5,
) -> list[dict]:
    anchor = conn.execute(
        """
        SELECT p.chapter_id, p.para_idx, p.novel_slug, c.chapter_num
        FROM paragraphs p
        JOIN chapters c ON c.id = p.chapter_id
        WHERE p.citation_id = ?
        """,
        (citation_id,),
    ).fetchone()
    if not anchor:
        return []
    lo = max(0, int(anchor["para_idx"]) - window)
    hi = int(anchor["para_idx"]) + window
    rows = conn.execute(
        """
        SELECT p.citation_id, p.novel_slug, c.chapter_num, p.para_idx, p.text, p.text_sha256
        FROM paragraphs p
        JOIN chapters c ON c.id = p.chapter_id
        WHERE p.chapter_id = ? AND p.para_idx BETWEEN ? AND ?
        ORDER BY p.para_idx
        """,
        (anchor["chapter_id"], lo, hi),
    ).fetchall()
    return [dict(r) for r in rows]


def build_evidence_dossier(
    conn: sqlite3.Connection,
    novel_slug: str,
    term_name: str,
    roles: list[str] | None = None,
    context: int = 2,
    limit: int = 8,
    max_tokens: int = 1800,
    era: tuple[int, int] | None = None,
) -> dict:
    validate_slug(novel_slug)
    term = _find_term_row(conn, novel_slug, term_name)
    term_id = int(term["id"])
    wanted_roles = roles or [
        "definition_cue",
        "breakthrough",
        "evolution_upgrade",
        "cost_limit",
        "combat",
    ]

    sql = """
        SELECT o.chapter_num, o.roles_json, p.id AS para_id, p.chapter_id,
               p.para_idx, p.citation_id, p.text, p.text_sha256
        FROM occurrences o
        JOIN paragraphs p ON p.id = o.paragraph_id
        WHERE o.term_id = ?
    """
    params: list = [term_id]
    if era is not None:
        sql += " AND o.chapter_num BETWEEN ? AND ?"
        params.extend([era[0], era[1]])
    sql += " ORDER BY o.chapter_num, p.para_idx"

    all_occs = conn.execute(sql, params).fetchall()
    if not all_occs:
        return {
            "novel": novel_slug,
            "term": term["canonical_name"],
            "normalized_name": term["normalized_name"],
            "category": term["category"],
            "first_chapter": int(term["first_chapter"]),
            "last_chapter": int(term["last_chapter"]),
            "coverage": {
                "total_mentions": 0,
                "selected_anchors": 0,
                "chapters_spanned": [],
                "mentions_by_role": {},
                "partial_coverage": False,
                "numeric_conflicts": [],
                "approx_tokens": 0,
            },
            "alias_map": {},
            "citation_hashes": {},
            "passages": [],
            "dossier_sha256": hashlib.sha256(b"").hexdigest()[:16],
        }

    role_counts: Counter[str] = Counter()
    unit_values: dict[str, set[str]] = defaultdict(set)
    chapters_spanned: list[int] = sorted({int(r["chapter_num"]) for r in all_occs})
    for r in all_occs:
        for role in json.loads(r["roles_json"]):
            role_counts[role] += 1
        for num, unit in _NUM_UNIT_RE.findall(r["text"]):
            unit_values[unit.lower().rstrip("s")].add(num.lower())

    numeric_conflicts = [
        f"{unit}: {sorted(vals)}"
        for unit, vals in sorted(unit_values.items())
        if len(vals) > 1
    ]

    # Stratified selection: earliest definition_cue / first_mention, latest hit, 1+ per role, then MMR novelty
    selected_indices: list[int] = []
    seen_para: set[int] = set()

    def _try_pick(idx: int) -> bool:
        pid = int(all_occs[idx]["para_id"])
        if pid in seen_para or len(selected_indices) >= limit:
            return False
        seen_para.add(pid)
        selected_indices.append(idx)
        return True

    # 1. Earliest definition_cue, else first occurrence
    def_idx = next(
        (i for i, r in enumerate(all_occs) if "definition_cue" in json.loads(r["roles_json"])),
        0,
    )
    _try_pick(def_idx)

    # 2. One per requested role
    for role in wanted_roles:
        match_i = next(
            (i for i, r in enumerate(all_occs) if role in json.loads(r["roles_json"]) and int(all_occs[i]["para_id"]) not in seen_para),
            None,
        )
        if match_i is not None:
            _try_pick(match_i)

    # 3. Latest occurrence (era coverage)
    _try_pick(len(all_occs) - 1)

    # 4. Fill remaining slots with novelty-filtered (Jaccard) spread across book
    if len(selected_indices) < limit:
        for i in range(0, len(all_occs)):
            if len(selected_indices) >= limit:
                break
            pid = int(all_occs[i]["para_id"])
            if pid in seen_para:
                continue
            cand_txt = all_occs[i]["text"]
            if any(_jaccard_tokens(cand_txt, all_occs[j]["text"]) > 0.72 for j in selected_indices):
                continue
            _try_pick(i)

    # Expand and merge overlapping +-context windows within the same chapter
    merged_ranges: dict[int, list[list[int]]] = defaultdict(list)
    for idx in selected_indices:
        r = all_occs[idx]
        ch_id = int(r["chapter_id"])
        lo = max(0, int(r["para_idx"]) - context)
        hi = int(r["para_idx"]) + context
        merged_ranges[ch_id].append([lo, hi])

    for ch_id in merged_ranges:
        segs = sorted(merged_ranges[ch_id])
        out: list[list[int]] = []
        for lo, hi in segs:
            if out and lo <= out[-1][1] + 1:
                out[-1][1] = max(out[-1][1], hi)
            else:
                out.append([lo, hi])
        merged_ranges[ch_id] = out

    # Fetch merged paragraphs in chapter order and enforce token budget
    passages: list[dict] = []
    alias_map: dict[str, str] = {}
    citation_hashes: dict[str, str] = {}
    used_tokens = 0
    hit_cits = {all_occs[i]["citation_id"] for i in selected_indices}

    ch_ids_sorted = sorted(merged_ranges.keys())
    e_num = 1
    budget_exhausted = False
    for ch_id in ch_ids_sorted:
        if budget_exhausted:
            break
        for lo, hi in merged_ranges[ch_id]:
            if budget_exhausted:
                break
            rows = conn.execute(
                """
                SELECT p.citation_id, p.novel_slug, c.chapter_num, p.para_idx, p.text, p.text_sha256
                FROM paragraphs p
                JOIN chapters c ON c.id = p.chapter_id
                WHERE p.chapter_id = ? AND p.para_idx BETWEEN ? AND ?
                ORDER BY p.para_idx
                """,
                (ch_id, lo, hi),
            ).fetchall()
            for row in rows:
                t_cost = _approx_tokens(row["text"]) + 12
                if used_tokens + t_cost > max_tokens and passages:
                    budget_exhausted = True
                    break
                alias = f"E{e_num}"
                e_num += 1
                alias_map[alias] = row["citation_id"]
                citation_hashes[row["citation_id"]] = row["text_sha256"]
                passages.append(
                    {
                        "alias": alias,
                        "citation_id": row["citation_id"],
                        "chapter_num": int(row["chapter_num"]),
                        "para_idx": int(row["para_idx"]),
                        "is_anchor": row["citation_id"] in hit_cits,
                        "text": row["text"],
                    }
                )
                used_tokens += t_cost

    partial = len(selected_indices) < len(all_occs) or len(passages) < len(all_occs)
    payload_str = json.dumps(
        {
            "novel": novel_slug,
            "term": term["canonical_name"],
            "passages": [(p["citation_id"], p["text"]) for p in passages],
        },
        sort_keys=True,
    )
    dossier_sha256 = hashlib.sha256(payload_str.encode("utf-8")).hexdigest()[:16]

    return {
        "novel": novel_slug,
        "term": term["canonical_name"],
        "normalized_name": term["normalized_name"],
        "category": term["category"],
        "first_chapter": int(term["first_chapter"]),
        "last_chapter": int(term["last_chapter"]),
        "coverage": {
            "total_mentions": len(all_occs),
            "selected_anchors": len(selected_indices),
            "chapters_spanned": [chapters_spanned[0], chapters_spanned[-1]],
            "mentions_by_role": dict(role_counts),
            "partial_coverage": partial,
            "numeric_conflicts": numeric_conflicts,
            "approx_tokens": used_tokens,
        },
        "alias_map": alias_map,
        "citation_hashes": citation_hashes,
        "passages": passages,
        "dossier_sha256": dossier_sha256,
    }


def format_dossier_markdown(dossier: dict) -> str:
    cov = dossier["coverage"]
    span = cov.get("chapters_spanned") or []
    span_str = f"ch {span[0]}–{span[-1]}" if span else "none"
    lines = [
        f"# Evidence Dossier: {dossier['term']} (`{dossier['novel']}`)",
        "",
        f"- **Category:** {dossier['category']}",
        f"- **First Chapter:** {dossier['first_chapter']}",
        f"- **Coverage:** {cov['total_mentions']} mentions across {span_str} (partial={cov['partial_coverage']})",
        f"- **Roles:** {json.dumps(cov['mentions_by_role'])}",
        f"- **Dossier SHA:** `{dossier['dossier_sha256']}`",
    ]
    if cov.get("numeric_conflicts"):
        lines.append(f"- **Numeric Conflicts/Evolutions:** {', '.join(cov['numeric_conflicts'])}")
    lines.append("")
    for p in dossier["passages"]:
        tag = "ANCHOR" if p.get("is_anchor") else "context"
        lines.append(f"### [{p['alias']}] `{p['citation_id']}` ({tag})")
        lines.append(p["text"])
        lines.append("")
    return "\n".join(lines)
