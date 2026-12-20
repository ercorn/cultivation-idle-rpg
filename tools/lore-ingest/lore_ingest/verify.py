from __future__ import annotations

import json
import re
import sqlite3
from dataclasses import dataclass

from lore_ingest.ingest import normalize_text
from lore_ingest.mine import normalize_term_key

_NUM_RE = re.compile(r"(?<!\w)\d+(?:\.\d+)?%?(?!\w)")
_NEGATION_RE = re.compile(
    r"\b(?:not|never|no|none|no\s+longer|without|cannot|can't|doesn't|don't|won't|isn't|aren't|unable|fails?\s+to|lack(?:s|ing)?|immune)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class VerifyResult:
    valid: bool
    needs_review: bool
    missing_citations: list[str]
    ungrounded_citations: list[str]
    numeric_mismatches: list[str]
    risk_flags: list[str]
    issues: list[str]


def _word_boundary_contains(text: str, needle: str) -> bool:
    if not needle:
        return False
    pattern = re.compile(rf"(?<!\w){re.escape(needle)}(?!\w)", re.IGNORECASE)
    return bool(pattern.search(text))


def verify_card(
    conn: sqlite3.Connection,
    card: dict,
    supplied_citations: set[str] | None = None,
    citation_hashes: dict[str, str] | None = None,
) -> VerifyResult:
    novel_slug = card.get("novel", "")
    term_name = card.get("term", "")
    norm_term = normalize_term_key(term_name)

    term_row = conn.execute(
        """
        SELECT t.id, t.canonical_name, t.aliases_json, t.first_chapter, t.category
        FROM terms t
        JOIN novels n ON n.id = t.novel_id
        WHERE n.slug = ? AND t.normalized_name = ?
        """,
        (novel_slug, norm_term),
    ).fetchone()

    aliases = [term_name]
    if term_row:
        aliases.append(term_row["canonical_name"])
        aliases.extend(json.loads(term_row["aliases_json"]))
    aliases = [normalize_text(a) for a in aliases if a]

    missing: list[str] = []
    ungrounded: list[str] = []
    numeric_mismatches: list[str] = []
    risk_flags: list[str] = []
    issues: list[str] = []
    unique_grounded: set[str] = set()
    has_uncited_claim = False

    if not term_row:
        risk_flags.append("unindexed_term")
        issues.append(f"Term {term_name!r} not found in indexed terms for {novel_slug}")

    def _check_citation(cid: str, quote: str | None, claim_text: str) -> None:
        row = conn.execute(
            """
            SELECT p.citation_id, p.novel_slug, p.chapter_id, p.para_idx,
                   p.text, p.text_sha256, c.chapter_num
            FROM paragraphs p
            JOIN chapters c ON c.id = p.chapter_id
            WHERE p.citation_id = ?
            """,
            (cid,),
        ).fetchone()
        if not row:
            missing.append(cid)
            issues.append(f"Citation {cid} does not exist")
            return
        if supplied_citations is not None and cid not in supplied_citations:
            ungrounded.append(cid)
            issues.append(f"Citation {cid} was not in supplied dossier")
            return
        if row["novel_slug"] != novel_slug:
            ungrounded.append(cid)
            issues.append(f"Cross-novel citation {cid} does not match {novel_slug}")
            return

        if citation_hashes and cid in citation_hashes and citation_hashes[cid] != row["text_sha256"]:
            risk_flags.append(f"drift:{cid}")
            issues.append(f"Paragraph hash drift detected for {cid}")

        p_text = normalize_text(row["text"])

        # Exact verbatim quote check on cited paragraph itself (no +-1 neighbor bleed)
        if quote is not None:
            q_norm = normalize_text(quote).lower().strip(" .,;:!?\"'")
            if len(q_norm) < 5 or q_norm not in p_text.lower():
                ungrounded.append(cid)
                issues.append(f"Evidence quote not found verbatim in {cid}")
                return

        # Strict term/alias match (NO generic FTS-token bypass!)
        term_present = any(_word_boundary_contains(p_text, a) for a in aliases)
        if not term_present:
            # Allow same-chapter para_idx - 1 pronoun continuation ONLY as a flagged weak ground
            prev_row = conn.execute(
                "SELECT text FROM paragraphs WHERE chapter_id = ? AND para_idx = ?",
                (row["chapter_id"], int(row["para_idx"]) - 1),
            ).fetchone()
            prev_present = bool(
                prev_row and any(_word_boundary_contains(normalize_text(prev_row["text"]), a) for a in aliases)
            )
            if prev_present:
                risk_flags.append(f"neighbor_ground:{cid}")
            else:
                ungrounded.append(cid)
                issues.append(f"Term {term_name!r} (or alias) absent from {cid}")
                return

        # Numeric parity check
        claim_nums = set(_NUM_RE.findall(claim_text))
        source_nums = set(_NUM_RE.findall(p_text))
        for n in sorted(claim_nums):
            if n not in source_nums:
                numeric_mismatches.append(f"{cid}: {n} not in cited text")
                issues.append(f"Numeric mismatch in {cid}: {n}")

        # Negation/polarity risk check
        if bool(_NEGATION_RE.search(claim_text)) != bool(_NEGATION_RE.search(quote or "")):
            if quote and (_NEGATION_RE.search(claim_text) or _NEGATION_RE.search(quote)):
                risk_flags.append(f"polarity:{cid}")

        unique_grounded.add(cid)

    # Check summary citations
    sum_text = card.get("summary", "")
    sum_cits = card.get("summary_citations", [])
    if sum_text and card.get("status") != "unknown" and not sum_cits:
        has_uncited_claim = True
        issues.append("Summary has text without summary_citations")
    for cid in sum_cits:
        _check_citation(cid, None, sum_text)

    # Check claim sections
    for section in ("effects", "costs_and_limits", "prerequisites"):
        for claim in card.get(section, []):
            c_text = claim.get("text", "")
            c_quote = claim.get("evidence_quote", "")
            c_cits = claim.get("citations", [])
            if c_text and not c_cits:
                has_uncited_claim = True
                ungrounded.append(f"{section}:empty_citations")
                issues.append(f"Uncited claim in {section}")
                continue
            for cid in c_cits:
                _check_citation(cid, c_quote, c_text)

    if term_row and card.get("first_chapter") != term_row["first_chapter"]:
        risk_flags.append("first_chapter_mismatch")
        issues.append(
            f"first_chapter {card.get('first_chapter')} != indexed {term_row['first_chapter']}"
        )

    valid = len(missing) == 0 and len(ungrounded) == 0 and not has_uncited_claim
    needs_review = (
        (not valid)
        or len(numeric_mismatches) > 0
        or len(risk_flags) > 0
        or len(unique_grounded) < 2
    )
    return VerifyResult(
        valid=valid,
        needs_review=needs_review,
        missing_citations=sorted(set(missing)),
        ungrounded_citations=sorted(set(ungrounded)),
        numeric_mismatches=numeric_mismatches,
        risk_flags=sorted(set(risk_flags)),
        issues=issues,
    )
