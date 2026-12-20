from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import tempfile
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from lore_ingest.db import load_card_schema, validate_slug
from lore_ingest.query import build_evidence_dossier, format_dossier_markdown
from lore_ingest.verify import verify_card

PROMPT_VERSION = "v1"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _safe_stem(key: str) -> str:
    safe = re.sub(r"[^a-z0-9_-]+", "_", key.lower()).strip("_") or "term"
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:8]
    return f"{safe[:64]}_{digest}"


def _atomic_write_text(path: Path, text: str, base_dir: Path | None = None) -> None:
    if base_dir is not None:
        base_resolved = base_dir.resolve()
        dest_resolved = path.resolve()
        if not dest_resolved.is_relative_to(base_resolved):
            raise ValueError(f"Refusing to write outside base directory: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=str(path.parent), suffix=".tmp")
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp_path, path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink()
        raise


def _build_prompt(dossier: dict) -> str:
    return (
        "You are extracting factual game-design notes strictly from the provided novel excerpts.\n"
        "Rules:\n"
        "- Use ONLY the opaque citation aliases ([E1], [E2], ...) listed below.\n"
        "- Every claim in effects/costs_and_limits/prerequisites MUST include a 5-25 word verbatim evidence_quote from the cited excerpt.\n"
        "- Do NOT invent numbers, mechanics, or prerequisites not explicitly stated. If absent, return empty arrays and status='partial' or 'unknown'.\n"
        "- Match first_chapter exactly to the dossier header.\n\n"
        + format_dossier_markdown(dossier)
    )


def _resolve_aliases_in_card(card: dict, alias_map: dict[str, str]) -> dict:
    out = json.loads(json.dumps(card))

    def _map_list(cits: list[str]) -> list[str]:
        return [alias_map.get(c, c) for c in cits]

    out["summary_citations"] = _map_list(out.get("summary_citations", []))
    for section in ("effects", "costs_and_limits", "prerequisites"):
        for claim in out.get(section, []):
            claim["citations"] = _map_list(claim.get("citations", []))
    return out


def _select_target_terms(
    conn: sqlite3.Connection,
    novel_slug: str,
    category: str | None,
    limit: int,
    backend: str,
) -> list[sqlite3.Row]:
    sql = """
        SELECT t.id, t.novel_id, t.canonical_name, t.normalized_name, t.category
        FROM terms t
        JOIN novels n ON n.id = t.novel_id
        WHERE n.slug = ? AND t.total_mentions > 0
          AND NOT EXISTS (
            SELECT 1 FROM extraction_jobs j
            WHERE j.novel_id = t.novel_id
              AND j.target_type = 'term'
              AND j.target_key = t.normalized_name
              AND j.backend = ?
              AND j.status IN ('done', 'exported')
          )
    """
    params: list = [novel_slug, backend]
    if category:
        sql += " AND t.category = ?"
        params.append(category)
    sql += " ORDER BY t.score DESC LIMIT ?"
    params.append(limit)
    return conn.execute(sql, params).fetchall()


def _call_ollama(prompt: str, model: str, schema: dict, timeout: int) -> tuple[dict, dict]:
    payload = {
        "model": model,
        "prompt": prompt,
        "stream": False,
        "format": schema,
        "options": {
            "num_ctx": 4096,
            "num_predict": 1024,
            "temperature": 0,
            "seed": 42,
        },
    }
    req = urllib.request.Request(
        "http://localhost:11434/api/generate",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    t0 = time.monotonic()
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    duration_ms = int((time.monotonic() - t0) * 1000)

    if data.get("done_reason") not in (None, "stop"):
        raise RuntimeError(f"Ollama stopped early: done_reason={data.get('done_reason')}")
    card = json.loads(data["response"])
    meta = {
        "prompt_tokens": data.get("prompt_eval_count"),
        "completion_tokens": data.get("eval_count"),
        "duration_ms": duration_ms,
    }
    return card, meta


def run_extraction_jobs(
    conn: sqlite3.Connection,
    novel_slug: str,
    backend: str,
    out_dir: Path,
    category: str | None = None,
    limit: int = 20,
    model: str = "qwen2.5:7b",
    timeout: int = 180,
    retry_failed: bool = False,
    recover_running: bool = False,
) -> dict:
    if backend not in ("export-only", "ollama", "gemini-batch"):
        raise ValueError(f"Unsupported backend: {backend}")
    validate_slug(novel_slug)

    out_dir = Path(out_dir)
    dossiers_dir = out_dir / "dossiers" / novel_slug
    cards_dir = out_dir / "cards" / novel_slug
    schema = load_card_schema()

    novel = conn.execute("SELECT id FROM novels WHERE slug = ?", (novel_slug,)).fetchone()
    if not novel:
        raise ValueError(f"Novel not found: {novel_slug}")
    novel_id = int(novel["id"])

    if recover_running:
        with conn:
            conn.execute(
                "UPDATE extraction_jobs SET status='pending', updated_at=? WHERE novel_id=? AND status='running'",
                (_now_iso(), novel_id),
            )

    terms = _select_target_terms(conn, novel_slug, category, limit, backend)
    processed = 0
    skipped = 0
    exported = 0
    failed = 0
    batch_lines: list[str] = []

    if not terms:
        skipped = conn.execute(
            "SELECT COUNT(*) FROM extraction_jobs WHERE novel_id=? AND backend=? AND status IN ('done', 'exported')",
            (novel_id, backend),
        ).fetchone()[0]

    for term in terms:
        target_key = term["normalized_name"]
        existing = conn.execute(
            """
            SELECT * FROM extraction_jobs
            WHERE novel_id=? AND target_type='term' AND target_key=? AND backend=?
            """,
            (novel_id, target_key, backend),
        ).fetchone()
        if existing:
            if existing["status"] in ("done", "exported"):
                skipped += 1
                continue
            if existing["status"] == "running" and not recover_running:
                skipped += 1
                continue
            if existing["status"] == "failed" and not retry_failed:
                skipped += 1
                continue

        dossier = build_evidence_dossier(conn, novel_slug, term["canonical_name"])
        dossier_md = format_dossier_markdown(dossier)
        stem = _safe_stem(target_key)
        dossier_path = dossiers_dir / f"{stem}.md"
        _atomic_write_text(dossier_path, dossier_md, base_dir=out_dir)
        now = _now_iso()
        req_key = f"{novel_slug}:term:{target_key}:{dossier['dossier_sha256']}"
        model_label = model if backend == "ollama" else backend

        with conn:
            if existing:
                conn.execute(
                    """
                    UPDATE extraction_jobs
                    SET status='running', dossier_sha256=?, prompt_version=?, model_name=?,
                        supplied_citations_json=?, citation_hashes_json=?, dossier_path=?,
                        request_key=?, attempts=attempts+1, updated_at=?
                    WHERE id=?
                    """,
                    (
                        dossier["dossier_sha256"],
                        PROMPT_VERSION,
                        model_label,
                        json.dumps(dossier["alias_map"]),
                        json.dumps(dossier["citation_hashes"]),
                        str(dossier_path),
                        req_key,
                        now,
                        existing["id"],
                    ),
                )
                job_id = int(existing["id"])
            else:
                cur = conn.execute(
                    """
                    INSERT INTO extraction_jobs(
                      novel_id, target_type, target_key, backend, status, request_key,
                      dossier_sha256, prompt_version, model_name, supplied_citations_json,
                      citation_hashes_json, dossier_path, attempts, updated_at
                    )
                    VALUES (?, 'term', ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?, 1, ?)
                    """,
                    (
                        novel_id,
                        target_key,
                        backend,
                        req_key,
                        dossier["dossier_sha256"],
                        PROMPT_VERSION,
                        model_label,
                        json.dumps(dossier["alias_map"]),
                        json.dumps(dossier["citation_hashes"]),
                        str(dossier_path),
                        now,
                    ),
                )
                job_id = int(cur.lastrowid)

        if backend == "export-only":
            with conn:
                conn.execute(
                    "UPDATE extraction_jobs SET status='done', updated_at=? WHERE id=?",
                    (_now_iso(), job_id),
                )
            processed += 1
        elif backend == "gemini-batch":
            prompt = _build_prompt(dossier)
            line = {
                "key": req_key,
                "request": {
                    "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                    "generationConfig": {
                        "temperature": 0,
                        "responseMimeType": "application/json",
                        "responseJsonSchema": schema,
                    },
                },
            }
            batch_lines.append(json.dumps(line))
            with conn:
                conn.execute(
                    "UPDATE extraction_jobs SET status='exported', updated_at=? WHERE id=?",
                    (_now_iso(), job_id),
                )
            exported += 1
        elif backend == "ollama":
            prompt = _build_prompt(dossier)
            try:
                raw_card, meta = _call_ollama(prompt, model, schema, timeout)
                resolved = _resolve_aliases_in_card(raw_card, dossier["alias_map"])
                vres = verify_card(
                    conn,
                    resolved,
                    supplied_citations=set(dossier["alias_map"].values()),
                    citation_hashes=dossier["citation_hashes"],
                )
                resolved["needs_review"] = vres.needs_review
                card_path = cards_dir / f"{stem}.json"
                _atomic_write_text(card_path, json.dumps(resolved, indent=2), base_dir=out_dir)
                final_status = "done" if vres.valid else "needs_review"
                with conn:
                    conn.execute(
                        """
                        UPDATE extraction_jobs
                        SET status=?, card_path=?, prompt_tokens=?, completion_tokens=?,
                            duration_ms=?, error_msg=NULL, updated_at=?
                        WHERE id=?
                        """,
                        (
                            final_status,
                            str(card_path),
                            meta["prompt_tokens"],
                            meta["completion_tokens"],
                            meta["duration_ms"],
                            _now_iso(),
                            job_id,
                        ),
                    )
                processed += 1
            except Exception as exc:
                failed += 1
                with conn:
                    conn.execute(
                        "UPDATE extraction_jobs SET status='failed', error_msg=?, updated_at=? WHERE id=?",
                        (str(exc), _now_iso(), job_id),
                    )

    result: dict = {
        "processed": processed,
        "skipped": skipped,
        "exported": exported,
        "failed": failed,
    }
    if batch_lines:
        ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        batch_file = out_dir / f"{novel_slug}_gemini_batch_{ts}.jsonl"
        _atomic_write_text(batch_file, "\n".join(batch_lines) + "\n", base_dir=out_dir)
        result["batch_file"] = str(batch_file)
    return result


def import_gemini_batch(
    conn: sqlite3.Connection,
    output_jsonl: Path,
    cards_dir: Path,
) -> dict:
    output_jsonl = Path(output_jsonl)
    cards_dir = Path(cards_dir)
    imported = 0
    skipped = 0
    failed = 0

    for raw_line in output_jsonl.read_text(encoding="utf-8").splitlines():
        if not raw_line.strip():
            continue
        item = json.loads(raw_line)
        key = item.get("key")
        if not key:
            failed += 1
            continue
        job = conn.execute(
            """
            SELECT j.*, n.slug AS novel_slug
            FROM extraction_jobs j
            JOIN novels n ON n.id = j.novel_id
            WHERE j.request_key = ? AND j.backend = 'gemini-batch'
            """,
            (key,),
        ).fetchone()
        if not job:
            failed += 1
            continue
        if job["status"] == "stale":
            skipped += 1
            continue
        if job["status"] in ("done", "needs_review") and job["card_path"] and Path(job["card_path"]).exists():
            skipped += 1
            continue

        if item.get("error"):
            with conn:
                conn.execute(
                    "UPDATE extraction_jobs SET status='failed', error_msg=?, updated_at=? WHERE id=?",
                    (json.dumps(item["error"]), _now_iso(), job["id"]),
                )
            failed += 1
            continue

        candidates = item.get("response", {}).get("candidates", [])
        if not candidates:
            with conn:
                conn.execute(
                    "UPDATE extraction_jobs SET status='failed', error_msg='No candidates', updated_at=? WHERE id=?",
                    (_now_iso(), job["id"]),
                )
            failed += 1
            continue

        cand = candidates[0]
        finish = cand.get("finishReason", "STOP")
        if finish != "STOP":
            with conn:
                conn.execute(
                    "UPDATE extraction_jobs SET status='failed', error_msg=?, updated_at=? WHERE id=?",
                    (f"finishReason={finish}", _now_iso(), job["id"]),
                )
            failed += 1
            continue

        try:
            text = cand["content"]["parts"][0]["text"]
            raw_card = json.loads(text)
            alias_map = json.loads(job["supplied_citations_json"])
            c_hashes = json.loads(job["citation_hashes_json"]) if "citation_hashes_json" in job.keys() else {}
            resolved = _resolve_aliases_in_card(raw_card, alias_map)
            vres = verify_card(
                conn,
                resolved,
                supplied_citations=set(alias_map.values()),
                citation_hashes=c_hashes or None,
            )
            resolved["needs_review"] = vres.needs_review
            stem = _safe_stem(job["target_key"])
            card_path = cards_dir / job["novel_slug"] / f"{stem}.json"
            _atomic_write_text(card_path, json.dumps(resolved, indent=2), base_dir=cards_dir)
            usage = item.get("response", {}).get("usageMetadata", {})
            final_status = "done" if vres.valid else "needs_review"
            with conn:
                conn.execute(
                    """
                    UPDATE extraction_jobs
                    SET status=?, card_path=?, prompt_tokens=?, completion_tokens=?,
                        error_msg=NULL, updated_at=?
                    WHERE id=?
                    """,
                    (
                        final_status,
                        str(card_path),
                        usage.get("promptTokenCount"),
                        usage.get("candidatesTokenCount"),
                        _now_iso(),
                        job["id"],
                    ),
                )
            imported += 1
        except Exception as exc:
            failed += 1
            with conn:
                conn.execute(
                    "UPDATE extraction_jobs SET status='failed', error_msg=?, updated_at=? WHERE id=?",
                    (str(exc), _now_iso(), job["id"]),
                )

    return {"imported": imported, "skipped": skipped, "failed": failed}
