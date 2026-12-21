"""Deterministic $0 extra-spend content pack compiler.

Reads verified local lore-card JSON files, applies an explicit name-scrubbing
map (failing fast if any blocked term survives), normalizes power tiers onto
[0.0, 10.0], and emits validated pack JSON files without any external API calls.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any


def _apply_scrub(text: str, scrub_map: dict[str, str]) -> str:
    out = text
    for src, dst in sorted(scrub_map.items(), key=lambda kv: len(kv[0]), reverse=True):
        out = re.sub(re.escape(src), dst, out, flags=re.IGNORECASE)
    return out


def _assert_no_blocked_terms(payload: Any, blocked_terms: list[str], source_name: str) -> None:
    if not blocked_terms:
        return
    raw = json.dumps(payload, ensure_ascii=False)
    for term in blocked_terms:
        if re.search(re.escape(term), raw, flags=re.IGNORECASE):
            raise ValueError(f"Blocked term '{term}' survived scrubbing in {source_name}")


def _normalize_tier(value: Any) -> float:
    try:
        num = float(value)
    except (TypeError, ValueError):
        return 0.0
    if num != num:  # NaN
        return 0.0
    return round(max(0.0, min(10.0, num)), 3)


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")
    return slug or "entry"


def compile_content_pack(
    cards_dir: Path,
    out_dir: Path,
    *,
    scrub_map: dict[str, str] | None = None,
    blocked_terms: list[str] | None = None,
) -> dict[str, Any]:
    """Compile verified lore cards into normalized v3 content pack JSON files."""
    smap = scrub_map or {}
    blocked = blocked_terms or []

    abilities: list[dict[str, Any]] = []
    paths: list[dict[str, Any]] = []
    monsters: list[dict[str, Any]] = []
    arcs: list[dict[str, Any]] = []
    seen_ids: dict[str, set[str]] = {
        "abilities": set(),
        "paths": set(),
        "monsters": set(),
        "arcs": set(),
    }

    if cards_dir.exists():
        for card_path in sorted(cards_dir.glob("*.json")):
            card = json.loads(card_path.read_text(encoding="utf-8"))
            category = str(card.get("category", "ability")).lower()
            raw_name = str(card.get("canonical_name") or card.get("name") or card_path.stem)
            clean_name = _apply_scrub(raw_name, smap)
            clean_desc = _apply_scrub(str(card.get("summary") or card.get("description") or ""), smap)
            tier = _normalize_tier(card.get("power_tier", card.get("minTier", 0.0)))
            tags = [str(t).lower() for t in card.get("tags", ["qi"]) if isinstance(t, str)] or ["qi"]

            entry: dict[str, Any] = {
                "id": _slugify(clean_name),
                "name": clean_name,
                "description": clean_desc,
                "minTier": tier,
                "tags": tags,
            }

            if category in ("ability", "technique", "spell"):
                bucket = "abilities"
                entry["pathId"] = str(card.get("path_id", "orthodox_qi"))
                entry["slot"] = str(card.get("slot", "action"))
                entry["targeting"] = card.get("targeting", {"shape": "single", "range": 2, "requiresLoS": True})
                entry["costs"] = card.get("costs", {"qi": 5, "stamina": 4})
                entry["ops"] = card.get("ops", [{"op": "DAMAGE", "amount": 8, "element": "qi"}])
                target_list = abilities
            elif category in ("path", "realm", "system"):
                bucket = "paths"
                target_list = paths
            elif category in ("monster", "beast", "creature"):
                bucket = "monsters"
                entry["role"] = str(card.get("role", "predator"))
                entry["biomes"] = list(card.get("biomes", ["spirit_valley"]))
                entry["maxTier"] = _normalize_tier(card.get("maxTier", max(tier + 2.0, tier)))
                entry["hp"] = int(max(1, card.get("hp", 28)))
                entry["atk"] = int(max(1, card.get("atk", 7)))
                entry["def"] = int(max(0, card.get("def", 2)))
                entry["speed"] = int(max(1, card.get("speed", 10)))
                entry["faction"] = str(card.get("faction", "beast"))
                target_list = monsters
            elif category in ("arc", "event"):
                bucket = "arcs"
                target_list = arcs
            else:
                bucket = "abilities"
                entry["pathId"] = str(card.get("path_id", "orthodox_qi"))
                entry["slot"] = str(card.get("slot", "action"))
                entry["targeting"] = card.get("targeting", {"shape": "single", "range": 2, "requiresLoS": True})
                entry["costs"] = card.get("costs", {"qi": 5, "stamina": 4})
                entry["ops"] = card.get("ops", [{"op": "DAMAGE", "amount": 8, "element": "qi"}])
                target_list = abilities

            _assert_no_blocked_terms(entry, blocked, card_path.name)
            if entry["id"] in seen_ids[bucket]:
                raise ValueError(f"Duplicate id '{entry['id']}' in {bucket} from {card_path.name}")
            seen_ids[bucket].add(entry["id"])
            target_list.append(entry)

    out_dir.mkdir(parents=True, exist_ok=True)
    manifest = {
        "schemaVersion": 1,
        "costUsd": 0,
        "counts": {
            "abilities": len(abilities),
            "paths": len(paths),
            "monsters": len(monsters),
            "arcs": len(arcs),
        },
    }

    (out_dir / "abilities.json").write_text(json.dumps(abilities, indent=2), encoding="utf-8")
    (out_dir / "paths.json").write_text(json.dumps(paths, indent=2), encoding="utf-8")
    (out_dir / "monsters.json").write_text(json.dumps(monsters, indent=2), encoding="utf-8")
    (out_dir / "arcs.json").write_text(json.dumps(arcs, indent=2), encoding="utf-8")
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest
