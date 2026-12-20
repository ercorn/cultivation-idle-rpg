from __future__ import annotations

import json
import sqlite3
from collections import defaultdict

from lore_ingest.db import validate_slug


def build_timeline(
    conn: sqlite3.Connection,
    novel_slug: str,
    category: str = "realm",
    bin_size: int | None = None,
    top_k: int = 3,
) -> list[dict]:
    validate_slug(novel_slug)
    novel = conn.execute("SELECT id FROM novels WHERE slug = ?", (novel_slug,)).fetchone()
    if not novel:
        raise ValueError(f"Novel not found: {novel_slug}")
    novel_id = int(novel["id"])

    ch_row = conn.execute(
        "SELECT MIN(chapter_num), MAX(chapter_num), COUNT(*) FROM chapters WHERE novel_id = ? AND chapter_kind IN ('main', 'prologue', 'extra')",
        (novel_id,),
    ).fetchone()
    if not ch_row or ch_row[2] == 0:
        return []
    min_ch = int(ch_row[0])
    max_ch = int(ch_row[1])
    total_ch = int(ch_row[2])

    win = bin_size if (bin_size and bin_size > 0) else max(10, min(50, total_ch // 40 or 10))
    stride = max(1, win // 2)

    rows = conn.execute(
        """
        SELECT t.canonical_name, o.chapter_num, o.roles_json
        FROM occurrences o
        JOIN terms t ON t.id = o.term_id
        WHERE t.novel_id = ? AND t.category = ?
        ORDER BY o.chapter_num
        """,
        (novel_id, category),
    ).fetchall()

    # Compute baseline chapter frequency for burstiness normalization
    term_chapters: dict[str, set[int]] = defaultdict(set)
    term_weighted_by_ch: dict[int, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for r in rows:
        name = r["canonical_name"]
        ch = int(r["chapter_num"])
        roles = json.loads(r["roles_json"])
        weight = 1.5 if "breakthrough" in roles else 1.0
        term_chapters[name].add(ch)
        term_weighted_by_ch[ch][name] += weight

    windows: list[dict] = []
    start = min_ch
    while start <= max_ch:
        end = min(max_ch, start + win - 1)
        win_ch_count = max(1, end - start + 1)
        scores: dict[str, float] = {}
        distinct_ch: dict[str, set[int]] = defaultdict(set)

        for ch in range(start, end + 1):
            for name, w in term_weighted_by_ch.get(ch, {}).items():
                scores[name] = scores.get(name, 0.0) + w
                distinct_ch[name].add(ch)

        ranked: list[tuple[float, str, int]] = []
        for name, raw_score in scores.items():
            df_win = len(distinct_ch[name]) / win_ch_count
            norm_rate = raw_score / win_ch_count
            baseline = max(1e-4, len(term_chapters[name]) / max(1, total_ch))
            burst_score = round((df_win * norm_rate) / (0.1 + baseline), 4)
            ranked.append((burst_score, name, len(distinct_ch[name])))

        ranked.sort(key=lambda item: (-item[0], item[1]))
        top_terms = [
            {"term": name, "score": sc, "chapters": chs}
            for sc, name, chs in ranked[:top_k]
        ]
        dominant = top_terms[0]["term"] if top_terms else None
        windows.append(
            {
                "start_chapter": start,
                "end_chapter": end,
                "dominant_term": dominant,
                "top_terms": top_terms,
                "inflection": False,
            }
        )
        if end >= max_ch:
            break
        start += stride

    # 2-window hysteresis for inflection detection
    if windows:
        active = windows[0]["dominant_term"]
        for i in range(1, len(windows)):
            cur = windows[i]["dominant_term"]
            if not cur or cur == active:
                continue
            confirmed = i + 1 < len(windows) and windows[i + 1]["dominant_term"] == cur
            if confirmed:
                windows[i]["inflection"] = True
                active = cur

    return windows
