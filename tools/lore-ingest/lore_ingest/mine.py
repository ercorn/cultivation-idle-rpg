from __future__ import annotations

import json
import math
import re
import sqlite3
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

import ahocorasick

from lore_ingest.db import validate_slug
from lore_ingest.ingest import normalize_text
from lore_ingest.rules import RulePack

_CONNECTORS = frozenset({"of", "the", "in", "to", "and", "for", "a", "an", "from"})
_RANK_COLON_RE = re.compile(
    r"\b(?:Sequence|Rank|Circle|Level|Layer|Stage|Volume)\s+\d+(?:\s*:\s*[A-Z][\w'-]*(?:\s+[A-Z][\w'-]*){0,2}|\s+[A-Z][\w'-]+(?:\s+[A-Z][\w'-]+){0,2})"
)
_ACRONYM_PHRASE_RE = re.compile(
    r"\b(?:[A-Z]\.){2,}(?:\s+[A-Z][\w'-]+){0,2}"
)
_TITLE_PHRASE_RE = re.compile(
    r"\b(?:\d+(?:st|nd|rd|th)(?:-|\s+))?[A-Z][\w'-]*(?:\s+(?:of|in|to|and|from|for)\s+the\s+[A-Z][\w'-]*|\s+(?:of|the|in|to|and|from|for|a|an)\s+[A-Z][\w'-]*|\s+[A-Z][\w'-]*){1,6}\b"
)
_BRACKET_RE = re.compile(r"\[([A-Z][^\]\n]{1,50})\]")


@dataclass(frozen=True)
class MineResult:
    terms_count: int
    occurrences_count: int


@dataclass(frozen=True)
class _TermEntry:
    term_id: int
    canonical_name: str
    normalized_name: str
    category: str
    case_sensitive: bool
    display_len: int


def _is_word_char(ch: str) -> bool:
    return ch.isalnum() or ch == "_"


def normalize_term_key(name: str) -> str:
    s = normalize_text(name).lower()
    s = re.sub(r"\s+", " ", s).strip(" .,;:!?\"'[]")
    return s


def _is_all_caps_shout(phrase: str) -> bool:
    letters = [c for c in phrase if c.isalpha()]
    return len(letters) >= 2 and all(c.isupper() for c in letters)


def _safe_singular(word: str) -> str:
    lw = word.lower()
    # Never truncate words ending in -us, -ss, -is (Magus, Lotus, Genesis, Chaos, Focus, Status, Nexus)
    if len(lw) <= 3 or lw.endswith(("us", "ss", "is", "as", "os")):
        return lw
    if lw.endswith("s"):
        return lw[:-1]
    return lw


def _strip_leading_noise(phrase: str, stop_words: frozenset[str]) -> str:
    cleaned = phrase.strip(" .,;:!?\"'[]")
    # Strip trailing possessive 's
    cleaned = re.sub(r"'s$", "", cleaned)
    words = cleaned.split()
    while words:
        first = words[0]
        # Keep titles like "Lord of Hell" when followed by a connector
        if first in stop_words and len(words) >= 3 and words[1].lower() in _CONNECTORS and first.lower() not in _CONNECTORS:
            break
        if first in stop_words or first.lower() in _CONNECTORS:
            words.pop(0)
        else:
            break
    while words and words[-1].lower() in _CONNECTORS:
        words.pop()
    return " ".join(words)


def _classify_term(
    name: str,
    rules: RulePack,
    hearst_counts: Counter[str],
) -> tuple[str, list[str]]:
    norm = normalize_term_key(name)
    if norm in rules.category_overrides:
        return rules.category_overrides[norm], []

    words = name.split()
    last_word = words[-1] if words else ""
    last_lower = _safe_singular(last_word)

    suffix_matches: list[tuple[int, str]] = []
    hearst_matches: list[tuple[int, int, str]] = []
    for cat_name, cat in rules.categories.items():
        if norm in cat.exclude_phrases:
            continue
        suffix_hit = any(
            last_word.lower() == s.lower() or last_lower == s.lower()
            for s in cat.suffixes
        )
        prefix_hit = any(
            words and words[0].lower() == s.lower() and len(words) >= 2
            for s in cat.suffixes
        )
        if suffix_hit or prefix_hit:
            suffix_matches.append((cat.priority, cat_name))
        elif hearst_counts.get(cat_name, 0) >= 2:
            hearst_matches.append((hearst_counts[cat_name], cat.priority, cat_name))

    if suffix_matches:
        suffix_matches.sort(key=lambda pair: (-pair[0], pair[1]))
        primary = suffix_matches[0][1]
        secondary = [c for _, c in suffix_matches[1:]]
        return primary, secondary
    if hearst_matches:
        hearst_matches.sort(key=lambda t: (-t[0], -t[1], t[2]))
        return hearst_matches[0][2], [c for _, _, c in hearst_matches[1:]]
    return "unknown", []


def _is_mid_sentence(text: str, start: int) -> bool:
    idx = start - 1
    while idx >= 0 and text[idx] in " \t\"'([":
        idx -= 1
    return idx >= 0 and text[idx] not in ".!?\n"


def _extract_candidates(text: str, rules: RulePack) -> tuple[list[tuple[str, bool]], dict[str, Counter[str]]]:
    """Return ([(phrase, is_strong)], {norm_name: Counter(hearst_categories)})."""
    found: list[tuple[str, bool]] = []
    hearst_hits: dict[str, Counter[str]] = defaultdict(Counter)

    for pat in (_RANK_COLON_RE, _ACRONYM_PHRASE_RE, _BRACKET_RE):
        for m in pat.finditer(text):
            raw = m.group(1) if pat is _BRACKET_RE else m.group(0)
            cleaned = _strip_leading_noise(raw, rules.stop_words)
            if cleaned and not _is_all_caps_shout(cleaned):
                found.append((cleaned, True))

    for cat_name, cat in rules.categories.items():
        for h_pat in cat.hearst_patterns:
            for m in h_pat.finditer(text):
                raw = m.group(1)
                cleaned = _strip_leading_noise(raw, rules.stop_words)
                if cleaned and not _is_all_caps_shout(cleaned):
                    words = cleaned.split()
                    if any(w not in rules.stop_words and w.lower() not in _CONNECTORS for w in words):
                        found.append((cleaned, True))
                        hearst_hits[normalize_term_key(cleaned)][cat_name] += 1

    for m in _TITLE_PHRASE_RE.finditer(text):
        raw = m.group(0)
        cleaned = _strip_leading_noise(raw, rules.stop_words)
        if not cleaned or _is_all_caps_shout(cleaned):
            continue
        words = cleaned.split()
        if len(words) < 2:
            continue
        if all(w in rules.stop_words or w.lower() in _CONNECTORS for w in words):
            continue
        found.append((cleaned, _is_mid_sentence(text, m.start())))

    return found, hearst_hits


def _extract_sentence_window(text: str, span_start: int, span_end: int) -> str:
    # Expand to sentence boundary (capped at +-120 chars) and blank out the matched term itself
    left = max(0, span_start - 120)
    right = min(len(text), span_end + 120)
    for i in range(span_start - 1, left - 1, -1):
        if text[i] in ".!?":
            left = i + 1
            break
    for i in range(span_end, right):
        if text[i] in ".!?":
            right = i + 1
            break
    prefix = text[left:span_start]
    suffix = text[span_end:right]
    return f"{prefix} {suffix}"


def _tag_roles(text: str, span_start: int, span_end: int, rules: RulePack) -> list[str]:
    window = _extract_sentence_window(text, span_start, span_end)
    roles: list[str] = []
    for role_name, patterns in rules.context_roles.items():
        if any(p.search(window) for p in patterns):
            roles.append(role_name)
    return roles


def mine_novel(
    conn: sqlite3.Connection,
    novel_slug: str,
    rules: RulePack,
    seed_file: Path | None = None,
    curated_file: Path | None = None,
) -> MineResult:
    validate_slug(novel_slug)
    novel_row = conn.execute(
        "SELECT id FROM novels WHERE slug = ?", (novel_slug,)
    ).fetchone()
    if not novel_row:
        raise ValueError(f"Novel not found: {novel_slug}")
    novel_id = int(novel_row["id"])

    # Load only main/prologue/extra chapters
    para_rows = conn.execute(
        """
        SELECT p.id, c.chapter_num, p.text
        FROM paragraphs p
        JOIN chapters c ON c.id = p.chapter_id
        WHERE p.novel_id = ? AND c.chapter_kind IN ('main', 'prologue', 'extra')
        ORDER BY c.chapter_num, p.para_idx
        """,
        (novel_id,),
    ).fetchall()

    # Load existing manual terms so re-mining preserves them
    preserved_manual: dict[str, dict] = {}
    for r in conn.execute(
        "SELECT canonical_name, normalized_name, aliases_json, category, tags_json, case_sensitive FROM terms WHERE novel_id = ? AND source = 'manual'",
        (novel_id,),
    ).fetchall():
        preserved_manual[r["normalized_name"]] = dict(r)

    # Also apply curated overlay manual_terms
    curated_aliases: dict[str, str] = {
        normalize_term_key(k): normalize_term_key(v) for k, v in rules.aliases.items()
    }
    blocklist: set[str] = set(rules.blocklist)
    if curated_file and Path(curated_file).exists():
        curated_data = json.loads(Path(curated_file).read_text(encoding="utf-8"))
        for k, v in curated_data.get("aliases", {}).items():
            curated_aliases[normalize_term_key(k)] = normalize_term_key(v)
        blocklist.update(normalize_term_key(s) for s in curated_data.get("blocklist", []))
        for mt in curated_data.get("manual_terms", []):
            cname = normalize_text(mt["canonical_name"])
            nname = normalize_term_key(cname)
            preserved_manual[nname] = {
                "canonical_name": cname,
                "normalized_name": nname,
                "aliases_json": json.dumps(mt.get("aliases", [])),
                "category": mt.get("category", "unknown"),
                "tags_json": json.dumps(mt.get("tags", [])),
                "case_sensitive": int(mt.get("case_sensitive", 1 if len(cname.split()) == 1 else 0)),
            }

    # Consume manual_terms already parsed in rules.manual_terms
    for mt in rules.manual_terms:
        cname = normalize_text(mt["canonical_name"])
        nname = normalize_term_key(cname)
        preserved_manual[nname] = {
            "canonical_name": cname,
            "normalized_name": nname,
            "aliases_json": json.dumps(mt.get("aliases", [])),
            "category": mt.get("category", "unknown"),
            "tags_json": json.dumps(mt.get("tags", [])),
            "case_sensitive": int(mt.get("case_sensitive", 1 if len(cname.split()) == 1 else 0)),
        }

    # Count candidates & word stats
    cand_counts: Counter[str] = Counter()
    cand_display: dict[str, str] = {}
    cand_chapters: dict[str, set[int]] = defaultdict(set)
    cand_strong: set[str] = set()
    cand_hearst: dict[str, Counter[str]] = defaultdict(Counter)
    token_counts: Counter[str] = Counter()
    lower_word_counts: Counter[str] = Counter()
    title_word_counts: Counter[str] = Counter()
    total_tokens = 0
    main_chapter_set: set[int] = set()

    for pr in para_rows:
        text = pr["text"]
        ch_num = int(pr["chapter_num"])
        main_chapter_set.add(ch_num)

        for tok in text.split():
            stripped = tok.strip(".,;:!?\"'()[]")
            if not stripped:
                continue
            total_tokens += 1
            lt = stripped.lower()
            token_counts[lt] += 1
            if stripped.islower():
                lower_word_counts[lt] += 1
            elif stripped[0].isupper() and not stripped.isupper():
                title_word_counts[lt] += 1

        cands, h_hits = _extract_candidates(text, rules)
        for phrase, is_strong in cands:
            norm = normalize_term_key(phrase)
            if (
                not norm
                or norm in rules.exclude_phrases
                or norm in blocklist
                or norm in {w.lower() for w in rules.stop_words}
            ):
                continue
            cand_counts[norm] += 1
            cand_chapters[norm].add(ch_num)
            if norm not in cand_display:
                cand_display[norm] = phrase
            if is_strong:
                cand_strong.add(norm)
            if norm in h_hits:
                cand_hearst[norm].update(h_hits[norm])

    # Load optional seed file
    seed_terms: dict[str, str] = {}
    if seed_file and Path(seed_file).exists():
        for line in Path(seed_file).read_text(encoding="utf-8").splitlines():
            clean = normalize_text(line)
            if clean:
                norm = normalize_term_key(clean)
                if norm and norm not in blocklist:
                    seed_terms[norm] = clean

    main_chapter_count = max(1, len(main_chapter_set))
    df_floor = max(rules.min_chapters, int(0.002 * main_chapter_count))

    # Build final term dict: norm -> metadata
    final_terms: dict[str, dict] = {}
    for norm, count in cand_counts.items():
        if norm in blocklist:
            continue
        ch_df = len(cand_chapters[norm])
        has_hearst = bool(cand_hearst.get(norm))
        words = norm.split()
        # Length-aware NPMI-flavored salience + C-value boost
        if ch_df < df_floor and not (has_hearst and count >= 2):
            continue
        if len(words) == 1 and not has_hearst:
            continue
        cat, secondary = _classify_term(cand_display[norm], rules, cand_hearst.get(norm, Counter()))
        if cat == "unknown" and norm not in cand_strong:
            continue
        # Basic NPMI score
        p_phrase = count / max(1, total_tokens)
        p_parts = 1.0
        for w in words:
            p_parts *= max(1, token_counts.get(w, 1)) / max(1, total_tokens)
        pmi = math.log2(max(1e-12, p_phrase / max(1e-12, p_parts)))
        npmi = pmi / max(1e-6, -math.log2(max(1e-12, p_phrase)))
        c_val = math.log2(max(2, len(words))) * count
        score = round(c_val * (1.0 + max(0.0, npmi)), 4)

        is_single = len(words) == 1
        final_terms[norm] = {
            "canonical_name": cand_display[norm],
            "normalized_name": norm,
            "aliases": [],
            "category": cat,
            "tags": secondary,
            "source": "mined",
            "case_sensitive": is_single,
            "score": score,
        }

    # Merge seeds (single-word terms default to case_sensitive=True)
    for norm, display in seed_terms.items():
        if norm in final_terms:
            continue
        cat, secondary = _classify_term(display, rules, cand_hearst.get(norm, Counter()))
        is_single = len(norm.split()) == 1
        common_lower = is_single or (
            lower_word_counts.get(norm, 0) / (title_word_counts.get(norm, 0) + 1) > 2.0
        )
        final_terms[norm] = {
            "canonical_name": display,
            "normalized_name": norm,
            "aliases": [],
            "category": cat,
            "tags": secondary,
            "source": "seed",
            "case_sensitive": common_lower,
            "score": float(cand_counts.get(norm, 1)) + 1.0,
        }

    # Merge preserved manual / curated terms
    for norm, mdata in preserved_manual.items():
        if norm in blocklist:
            continue
        final_terms[norm] = {
            "canonical_name": mdata["canonical_name"],
            "normalized_name": norm,
            "aliases": json.loads(mdata["aliases_json"]),
            "category": mdata["category"],
            "tags": json.loads(mdata["tags_json"]),
            "source": "manual",
            "case_sensitive": bool(mdata["case_sensitive"]),
            "score": final_terms[norm]["score"] if norm in final_terms else 10.0,
        }

    # Apply explicit curated aliases first (skip blocklisted sources, avoid dual-registering manual terms)
    for short_norm, canon_norm in curated_aliases.items():
        if short_norm in blocklist or canon_norm not in final_terms or short_norm == canon_norm:
            continue
        if short_norm in final_terms and final_terms[short_norm]["source"] == "manual":
            continue
        canon_entry = final_terms[canon_norm]
        if short_norm not in [normalize_term_key(a) for a in canon_entry["aliases"]]:
            canon_entry["aliases"].append(
                final_terms[short_norm]["canonical_name"] if short_norm in final_terms else short_norm
            )
        if short_norm in final_terms:
            del final_terms[short_norm]

    # Rebuild DB terms and run Aho-Corasick concordance pass
    with conn:
        conn.execute("DELETE FROM terms WHERE novel_id = ?", (novel_id,))
        term_id_by_norm: dict[str, int] = {}
        for norm, meta in final_terms.items():
            cur = conn.execute(
                """
                INSERT INTO terms(
                  novel_id, canonical_name, normalized_name, aliases_json,
                  category, tags_json, source, case_sensitive, score,
                  first_chapter, last_chapter, total_mentions
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0)
                """,
                (
                    novel_id,
                    meta["canonical_name"],
                    norm,
                    json.dumps(meta["aliases"]),
                    meta["category"],
                    json.dumps(meta["tags"]),
                    meta["source"],
                    int(meta["case_sensitive"]),
                    meta["score"],
                ),
            )
            term_id_by_norm[norm] = int(cur.lastrowid)

        # Build Aho-Corasick automaton with list[TermEntry] per lowercase key
        automaton = ahocorasick.Automaton()
        key_entries: dict[str, list[_TermEntry]] = defaultdict(list)
        for norm, meta in final_terms.items():
            tid = term_id_by_norm[norm]
            entry = _TermEntry(
                term_id=tid,
                canonical_name=meta["canonical_name"],
                normalized_name=norm,
                category=meta["category"],
                case_sensitive=meta["case_sensitive"],
                display_len=len(norm),
            )
            key_entries[norm].append(entry)
            for alias in meta["aliases"]:
                anorm = normalize_term_key(alias)
                if anorm:
                    key_entries[anorm].append(
                        _TermEntry(
                            term_id=tid,
                            canonical_name=meta["canonical_name"],
                            normalized_name=norm,
                            category=meta["category"],
                            case_sensitive=len(anorm.split()) == 1,
                            display_len=len(anorm),
                        )
                    )

        if not key_entries:
            return MineResult(terms_count=len(final_terms), occurrences_count=0)

        for key, entries in key_entries.items():
            automaton.add_word(key, entries)
        automaton.make_automaton()

        occ_rows: list[tuple] = []
        stats_mentions: Counter[int] = Counter()
        stats_first: dict[int, int] = {}
        stats_last: dict[int, int] = {}

        for pr in para_rows:
            p_id = int(pr["id"])
            ch_num = int(pr["chapter_num"])
            text = pr["text"]
            folded = text.lower()
            if len(folded) != len(text):
                # Fallback guard for rare Unicode length-changing casefolds
                continue

            raw_hits: list[tuple[int, int, _TermEntry]] = []
            for end_idx, entries in automaton.iter(folded):
                for entry in entries:
                    start_idx = end_idx - entry.display_len + 1
                    end_excl = end_idx + 1
                    # Strict word boundaries
                    if start_idx > 0 and _is_word_char(text[start_idx - 1]):
                        continue
                    if end_excl < len(text) and _is_word_char(text[end_excl]):
                        continue
                    # Per-term case sensitivity check for single-word / ambiguous terms
                    if entry.case_sensitive and not text[start_idx:end_excl][0].isupper():
                        continue
                    raw_hits.append((start_idx, end_excl, entry))

            if not raw_hits:
                continue

            # Exact interval scheduling: longest span wins, tie-break by earliest start
            raw_hits.sort(key=lambda h: (-(h[1] - h[0]), h[0]))
            occupied: list[tuple[int, int]] = []
            for start_idx, end_excl, entry in raw_hits:
                if any(not (end_excl <= os or start_idx >= oe) for os, oe in occupied):
                    continue
                occupied.append((start_idx, end_excl))
                roles = _tag_roles(text, start_idx, end_excl, rules)
                occ_rows.append(
                    (
                        entry.term_id,
                        p_id,
                        ch_num,
                        start_idx,
                        end_excl,
                        json.dumps(roles),
                    )
                )
                stats_mentions[entry.term_id] += 1
                if entry.term_id not in stats_first or ch_num < stats_first[entry.term_id]:
                    stats_first[entry.term_id] = ch_num
                if entry.term_id not in stats_last or ch_num > stats_last[entry.term_id]:
                    stats_last[entry.term_id] = ch_num

        if occ_rows:
            conn.executemany(
                """
                INSERT OR IGNORE INTO occurrences(
                  term_id, paragraph_id, chapter_num, span_start, span_end, roles_json
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                occ_rows,
            )

        for norm, tid in term_id_by_norm.items():
            mentions = stats_mentions.get(tid, 0)
            wlen = max(2, len(norm.split()))
            recomputed_score = round(math.log2(wlen) * mentions, 4) if mentions > 0 else 0.0
            conn.execute(
                """
                UPDATE terms
                SET total_mentions = ?, first_chapter = ?, last_chapter = ?, score = ?
                WHERE id = ?
                """,
                (
                    mentions,
                    stats_first.get(tid, 0),
                    stats_last.get(tid, 0),
                    recomputed_score,
                    tid,
                ),
            )

        conn.execute(
            "INSERT OR REPLACE INTO pipeline_meta(key, value) VALUES (?, ?)",
            (f"rules_sha256:{novel_slug}", rules.rules_sha256),
        )

    return MineResult(terms_count=len(final_terms), occurrences_count=len(occ_rows))
