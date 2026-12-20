from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from lore_ingest.compile_pack import compile_content_pack
from lore_ingest.db import init_db, validate_slug
from lore_ingest.extract import import_gemini_batch, run_extraction_jobs
from lore_ingest.ingest import ingest_file, search_fts
from lore_ingest.mine import mine_novel
from lore_ingest.query import build_evidence_dossier, format_dossier_markdown, get_passage
from lore_ingest.rules import load_rules
from lore_ingest.timeline import build_timeline
from lore_ingest.verify import verify_card
from lore_ingest.wiki_audit import audit_against_wiki


def _default_repo_root() -> Path:
    return Path(__file__).resolve().parents[3]


def main(argv: list[str] | None = None) -> int:
    repo = _default_repo_root()
    parser = argparse.ArgumentParser(prog="lore-ingest")
    parser.add_argument("--db", type=Path, default=repo / ".lore-local" / "corpus.sqlite")
    parser.add_argument("--rules-dir", type=Path, default=repo / "tools" / "lore-ingest" / "rules")
    parser.add_argument("--data-dir", type=Path, default=repo / ".lore-local")

    sub = parser.add_subparsers(dest="cmd", required=True)

    p_ing = sub.add_parser("ingest", help="Ingest an EPUB/TXT novel")
    p_ing.add_argument("--file", type=Path, required=True)
    p_ing.add_argument("--slug", required=True)
    p_ing.add_argument("--title", default=None)
    p_ing.add_argument("--author", default="")

    p_mine = sub.add_parser("mine", help="Mine terms and build Aho-Corasick concordance")
    p_mine.add_argument("--novel", required=True)
    p_mine.add_argument("--seed", type=Path, default=None)

    p_tl = sub.add_parser("timeline", help="Build sliding-window progression timeline")
    p_tl.add_argument("--novel", required=True)
    p_tl.add_argument("--category", default="realm")
    p_tl.add_argument("--bin-size", type=int, default=None)

    p_q = sub.add_parser("query", help="Surgical retrieval (term, passage, fts)")
    q_sub = p_q.add_subparsers(dest="qcmd", required=True)
    qt = q_sub.add_parser("term")
    qt.add_argument("name")
    qt.add_argument("--novel", required=True)
    qt.add_argument("--context", type=int, default=2)
    qt.add_argument("--limit", type=int, default=8)
    qt.add_argument("--max-tokens", type=int, default=1800)

    qp = q_sub.add_parser("passage")
    qp.add_argument("citation_id")
    qp.add_argument("--window", type=int, default=5)

    qf = q_sub.add_parser("fts")
    qf.add_argument("query_text")
    qf.add_argument("--novel", default=None)
    qf.add_argument("--limit", type=int, default=20)
    qf.add_argument("--raw", action="store_true")

    p_ext = sub.add_parser("extract", help="Run resumable extraction job queue")
    p_ext.add_argument("--novel", required=True)
    p_ext.add_argument("--backend", choices=["export-only", "ollama", "gemini-batch"], default="export-only")
    p_ext.add_argument("--category", default=None)
    p_ext.add_argument("--limit", type=int, default=20)
    p_ext.add_argument("--model", default="qwen2.5:7b")
    p_ext.add_argument("--timeout", type=int, default=180)
    p_ext.add_argument("--retry-failed", action="store_true")
    p_ext.add_argument("--recover-running", action="store_true")

    p_bi = sub.add_parser("batch-import", help="Import Gemini Batch output JSONL")
    p_bi.add_argument("--jsonl", type=Path, required=True)

    p_ver = sub.add_parser("verify", help="Verify Lore Card JSON provenance")
    p_ver.add_argument("--card", type=Path, default=None)
    p_ver.add_argument("--novel", default=None)
    p_ver.add_argument("--report", action="store_true")

    sub.add_parser("status", help="Show corpus and job queue summary")

    p_terms = sub.add_parser("terms", help="List top mined terms")
    p_terms.add_argument("--novel", required=True)
    p_terms.add_argument("--category", default=None)
    p_terms.add_argument("--limit", type=int, default=25)

    p_cp = sub.add_parser("compile-pack", help="Compile verified lore cards into $0 v3 JSON packs")
    p_cp.add_argument("--cards-dir", type=Path, required=True)
    p_cp.add_argument("--out-dir", type=Path, required=True)
    p_cp.add_argument("--scrub-map", type=Path, default=None)
    p_cp.add_argument("--blocked-terms", type=Path, default=None)

    p_wa = sub.add_parser("wiki-audit", help="Audit mined terms against MediaWiki categories")
    p_wa.add_argument("--novel", required=True)
    p_wa.add_argument("--write-seeds", action="store_true")
    p_wa.add_argument("--max-pages", type=int, default=4)

    args = parser.parse_args(argv)
    conn = init_db(args.db)
    try:
        if args.cmd == "ingest":
            validate_slug(args.slug)
            rules = load_rules(args.rules_dir, novel_slug=args.slug)
            res = ingest_file(conn, args.file, slug=args.slug, rules=rules, title=args.title, author=args.author)
            print(json.dumps(res.__dict__, indent=2))
        elif args.cmd == "mine":
            validate_slug(args.novel)
            curated = args.data_dir / "curated" / f"{args.novel}.json"
            seed = args.seed or (args.data_dir / "seeds" / f"{args.novel}.txt")
            rules = load_rules(args.rules_dir, novel_slug=args.novel, curated_path=curated if curated.exists() else None)
            res = mine_novel(conn, args.novel, rules, seed_file=seed if seed.exists() else None, curated_file=curated if curated.exists() else None)
            print(json.dumps(res.__dict__, indent=2))
        elif args.cmd == "timeline":
            tl = build_timeline(conn, args.novel, category=args.category, bin_size=args.bin_size)
            print(json.dumps(tl, indent=2))
        elif args.cmd == "query":
            if args.qcmd == "term":
                d = build_evidence_dossier(conn, args.novel, args.name, context=args.context, limit=args.limit, max_tokens=args.max_tokens)
                print(format_dossier_markdown(d))
            elif args.qcmd == "passage":
                for p in get_passage(conn, args.citation_id, window=args.window):
                    print(f"[{p['citation_id']}] {p['text']}")
            elif args.qcmd == "fts":
                for h in search_fts(conn, args.query_text, novel_slug=args.novel, limit=args.limit, raw=args.raw):
                    print(f"[{h['citation_id']}] {h['text']}")
        elif args.cmd == "extract":
            res = run_extraction_jobs(
                conn, args.novel, args.backend, args.data_dir,
                category=args.category, limit=args.limit, model=args.model,
                timeout=args.timeout, retry_failed=args.retry_failed, recover_running=args.recover_running,
            )
            print(json.dumps(res, indent=2))
        elif args.cmd == "batch-import":
            res = import_gemini_batch(conn, args.jsonl, args.data_dir / "cards")
            print(json.dumps(res, indent=2))
        elif args.cmd == "verify":
            if args.card:
                card = json.loads(args.card.read_text(encoding="utf-8"))
                job = conn.execute(
                    "SELECT supplied_citations_json, citation_hashes_json FROM extraction_jobs WHERE card_path=? LIMIT 1",
                    (str(args.card),),
                ).fetchone()
                supplied = set(json.loads(job["supplied_citations_json"]).values()) if job else None
                c_hashes = json.loads(job["citation_hashes_json"]) if job else None
                res = verify_card(conn, card, supplied_citations=supplied, citation_hashes=c_hashes)
                print(json.dumps(res.__dict__, indent=2))
                return 0 if res.valid else 1
            if args.novel:
                validate_slug(args.novel)
                rows = conn.execute(
                    """
                    SELECT j.target_key, j.card_path, j.supplied_citations_json, j.citation_hashes_json
                    FROM extraction_jobs j JOIN novels n ON n.id = j.novel_id
                    WHERE n.slug = ? AND j.card_path IS NOT NULL
                    """,
                    (args.novel,),
                ).fetchall()
                results = []
                all_valid = True
                for r in rows:
                    cp = Path(r["card_path"])
                    if not cp.exists():
                        continue
                    card = json.loads(cp.read_text(encoding="utf-8"))
                    supplied = set(json.loads(r["supplied_citations_json"]).values())
                    c_hashes = json.loads(r["citation_hashes_json"])
                    vr = verify_card(conn, card, supplied_citations=supplied, citation_hashes=c_hashes)
                    if not vr.valid:
                        all_valid = False
                    results.append({"term": r["target_key"], "card_path": str(cp), **vr.__dict__})
                print(json.dumps({"novel": args.novel, "checked": len(results), "results": results}, indent=2))
                return 0 if all_valid else 1
            parser.error("verify requires either --card or --novel")
        elif args.cmd == "status":
            novels = [dict(r) for r in conn.execute("SELECT slug, title, chapter_count, word_count FROM novels ORDER BY slug").fetchall()]
            jobs = {r[0]: r[1] for r in conn.execute("SELECT status, COUNT(*) FROM extraction_jobs GROUP BY status").fetchall()}
            print(json.dumps({"novels": novels, "jobs": jobs}, indent=2))
        elif args.cmd == "terms":
            sql = """
                SELECT t.canonical_name, t.category, t.total_mentions, t.first_chapter, t.last_chapter, t.score
                FROM terms t JOIN novels n ON n.id = t.novel_id
                WHERE n.slug = ?
            """
            params: list = [args.novel]
            if args.category:
                sql += " AND t.category = ?"
                params.append(args.category)
            sql += " ORDER BY t.score DESC LIMIT ?"
            params.append(args.limit)
            rows = [dict(r) for r in conn.execute(sql, params).fetchall()]
            print(json.dumps(rows, indent=2))
        elif args.cmd == "compile-pack":
            smap = json.loads(args.scrub_map.read_text(encoding="utf-8")) if args.scrub_map else {}
            blocked = json.loads(args.blocked_terms.read_text(encoding="utf-8")) if args.blocked_terms else []
            manifest = compile_content_pack(
                args.cards_dir,
                args.out_dir,
                scrub_map=smap,
                blocked_terms=blocked,
            )
            print(json.dumps(manifest, indent=2))
        elif args.cmd == "wiki-audit":
            validate_slug(args.novel)
            rules = load_rules(args.rules_dir, novel_slug=args.novel)
            if not rules.wiki_api_url or not rules.wiki_categories:
                parser.error(f"No wiki config found in rules/novels/{args.novel}.json")
            seed_path = (args.data_dir / "seeds" / f"{args.novel}.txt") if args.write_seeds else None
            report = audit_against_wiki(
                conn,
                novel_slug=args.novel,
                api_url=rules.wiki_api_url,
                categories=rules.wiki_categories,
                write_seeds_path=seed_path,
                max_pages_per_category=args.max_pages,
            )
            print(json.dumps(report, indent=2))
    finally:
        conn.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
