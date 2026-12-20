from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass, field
from pathlib import Path

from lore_ingest.db import validate_slug


@dataclass(frozen=True)
class CategoryRule:
    name: str
    priority: int
    suffixes: tuple[str, ...]
    hearst_patterns: tuple[re.Pattern[str], ...]
    exclude_phrases: frozenset[str]


@dataclass(frozen=True)
class RulePack:
    categories: dict[str, CategoryRule]
    context_roles: dict[str, tuple[re.Pattern[str], ...]]
    boilerplate_patterns: tuple[re.Pattern[str], ...]
    exclude_phrases: frozenset[str]
    stop_words: frozenset[str]
    min_chapters: int
    rules_sha256: str
    aliases: dict[str, str] = field(default_factory=dict)
    blocklist: frozenset[str] = field(default_factory=frozenset)
    category_overrides: dict[str, str] = field(default_factory=dict)
    manual_terms: tuple[dict, ...] = field(default_factory=tuple)
    wiki_api_url: str | None = None
    wiki_categories: tuple[str, ...] = field(default_factory=tuple)


def _merge_unique_list(base: list[str], extra: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for item in [*base, *extra]:
        if item not in seen:
            seen.add(item)
            out.append(item)
    return out


def _deep_merge_rules(base: dict, override: dict) -> dict:
    merged = json.loads(json.dumps(base))
    if "min_chapters" in override:
        merged["min_chapters"] = override["min_chapters"]
    for key in ("stop_words", "exclude_phrases", "boilerplate_patterns"):
        if key in override:
            merged[key] = _merge_unique_list(merged.get(key, []), override[key])
    if "categories" in override:
        cats = merged.setdefault("categories", {})
        for cat_name, cat_val in override["categories"].items():
            if cat_name not in cats:
                cats[cat_name] = cat_val
            else:
                target = cats[cat_name]
                if "priority" in cat_val:
                    target["priority"] = cat_val["priority"]
                for subkey in ("suffixes", "hearst_patterns", "exclude_phrases"):
                    if subkey in cat_val:
                        target[subkey] = _merge_unique_list(
                            target.get(subkey, []), cat_val[subkey]
                        )
    if "context_roles" in override:
        roles = merged.setdefault("context_roles", {})
        for role_name, cues in override["context_roles"].items():
            roles[role_name] = _merge_unique_list(roles.get(role_name, []), cues)
    if "aliases" in override:
        aliases = merged.setdefault("aliases", {})
        aliases.update(override["aliases"])
    if "category_overrides" in override:
        overrides = merged.setdefault("category_overrides", {})
        overrides.update(override["category_overrides"])
    if "wiki" in override:
        merged["wiki"] = override["wiki"]
    return merged


def load_rules(
    rules_dir: Path,
    novel_slug: str | None = None,
    curated_path: Path | None = None,
) -> RulePack:
    rules_dir = Path(rules_dir)
    base_data = json.loads((rules_dir / "base_rules.json").read_text(encoding="utf-8"))
    merged = base_data

    if novel_slug:
        validate_slug(novel_slug)
        novel_rule_file = rules_dir / "novels" / f"{novel_slug}.json"
        if novel_rule_file.exists():
            override_data = json.loads(novel_rule_file.read_text(encoding="utf-8"))
            merged = _deep_merge_rules(merged, override_data)

    aliases: dict[str, str] = dict(merged.get("aliases", {}))
    blocklist: set[str] = set()
    category_overrides: dict[str, str] = {
        k.strip().lower(): v for k, v in merged.get("category_overrides", {}).items()
    }
    manual_terms: list[dict] = []
    wiki_cfg = merged.get("wiki") or {}
    wiki_api_url: str | None = wiki_cfg.get("api_url")
    wiki_categories: tuple[str, ...] = tuple(wiki_cfg.get("categories", []))

    if curated_path and Path(curated_path).exists():
        curated = json.loads(Path(curated_path).read_text(encoding="utf-8"))
        aliases.update(curated.get("aliases", {}))
        blocklist.update(s.strip().lower() for s in curated.get("blocklist", []))
        category_overrides.update(
            {k.strip().lower(): v for k, v in curated.get("category_overrides", {}).items()}
        )
        manual_terms.extend(curated.get("manual_terms", []))

    digest_payload = json.dumps(
        {
            "merged": merged,
            "aliases": aliases,
            "blocklist": sorted(blocklist),
            "category_overrides": category_overrides,
            "manual_terms": manual_terms,
        },
        sort_keys=True,
    ).encode("utf-8")
    rules_sha256 = hashlib.sha256(digest_payload).hexdigest()

    categories: dict[str, CategoryRule] = {}
    for cat_name, cat_cfg in merged.get("categories", {}).items():
        # Hearst patterns are compiled case-sensitively so Title-Case capture stays accurate
        hearst = tuple(re.compile(p) for p in cat_cfg.get("hearst_patterns", []))
        categories[cat_name] = CategoryRule(
            name=cat_name,
            priority=int(cat_cfg.get("priority", 0)),
            suffixes=tuple(cat_cfg.get("suffixes", [])),
            hearst_patterns=hearst,
            exclude_phrases=frozenset(
                p.strip().lower() for p in cat_cfg.get("exclude_phrases", [])
            ),
        )

    context_roles: dict[str, tuple[re.Pattern[str], ...]] = {
        role_name: tuple(re.compile(cue, re.IGNORECASE) for cue in cues)
        for role_name, cues in merged.get("context_roles", {}).items()
    }
    boilerplate_patterns = tuple(
        re.compile(p, re.IGNORECASE) for p in merged.get("boilerplate_patterns", [])
    )

    return RulePack(
        categories=categories,
        context_roles=context_roles,
        boilerplate_patterns=boilerplate_patterns,
        exclude_phrases=frozenset(
            p.strip().lower() for p in merged.get("exclude_phrases", [])
        ),
        stop_words=frozenset(merged.get("stop_words", [])),
        min_chapters=int(merged.get("min_chapters", 2)),
        rules_sha256=rules_sha256,
        aliases=aliases,
        blocklist=frozenset(blocklist),
        category_overrides=category_overrides,
        manual_terms=tuple(manual_terms),
        wiki_api_url=wiki_api_url,
        wiki_categories=wiki_categories,
    )
