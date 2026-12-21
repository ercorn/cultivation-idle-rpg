from __future__ import annotations

import json
from pathlib import Path

import pytest

from lore_ingest.compile_pack import compile_content_pack


def test_compile_pack_scrubs_names_normalizes_tiers_and_writes_manifest(tmp_path: Path) -> None:
    cards_dir = tmp_path / "cards"
    out_dir = tmp_path / "out"
    cards_dir.mkdir()

    (cards_dir / "card1.json").write_text(
        json.dumps(
            {
                "canonical_name": "Meng Hao Hex",
                "category": "ability",
                "summary": "A hex used by Meng Hao in the Ninth Mountain.",
                "power_tier": 14.5,
                "tags": ["qi"],
            }
        ),
        encoding="utf-8",
    )

    manifest = compile_content_pack(
        cards_dir,
        out_dir,
        scrub_map={"Meng Hao": "Wanderer", "Ninth Mountain": "High Ridge"},
        blocked_terms=["Meng Hao", "Ninth Mountain"],
    )
    assert manifest["costUsd"] == 0
    assert manifest["counts"]["abilities"] == 1

    abilities = json.loads((out_dir / "abilities.json").read_text(encoding="utf-8"))
    assert len(abilities) == 1
    assert abilities[0]["name"] == "Wanderer Hex"
    assert abilities[0]["minTier"] == 10.0
    assert "Meng Hao" not in abilities[0]["description"]


def test_compile_pack_fails_fast_if_blocked_term_survives(tmp_path: Path) -> None:
    cards_dir = tmp_path / "cards"
    out_dir = tmp_path / "out"
    cards_dir.mkdir()

    (cards_dir / "bad.json").write_text(
        json.dumps(
            {
                "canonical_name": "Forbidden Art",
                "category": "ability",
                "summary": "Mentions Klein Moretti unredacted.",
                "power_tier": 3.0,
            }
        ),
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="Klein Moretti"):
        compile_content_pack(cards_dir, out_dir, blocked_terms=["Klein Moretti"])


def test_compile_pack_rejects_duplicate_ids(tmp_path: Path) -> None:
    cards_dir = tmp_path / "cards"
    out_dir = tmp_path / "out"
    cards_dir.mkdir()
    for fname in ("a.json", "b.json"):
        (cards_dir / fname).write_text(
            json.dumps({"canonical_name": "Same Art", "category": "ability", "power_tier": 1.0}),
            encoding="utf-8",
        )
    with pytest.raises(ValueError, match="Duplicate id"):
        compile_content_pack(cards_dir, out_dir)


def test_compile_pack_preserves_monster_fields(tmp_path: Path) -> None:
    cards_dir = tmp_path / "cards"
    out_dir = tmp_path / "out"
    cards_dir.mkdir()
    (cards_dir / "beast.json").write_text(
        json.dumps(
            {
                "canonical_name": "Ember Hound",
                "category": "monster",
                "role": "predator",
                "biomes": ["crimson_gorge"],
                "minTier": 1.0,
                "maxTier": 5.0,
                "hp": 42,
                "atk": 11,
                "def": 3,
                "speed": 11,
                "faction": "beast",
            }
        ),
        encoding="utf-8",
    )
    manifest = compile_content_pack(cards_dir, out_dir)
    assert manifest["counts"]["monsters"] == 1
    monsters = json.loads((out_dir / "monsters.json").read_text(encoding="utf-8"))
    assert monsters[0]["role"] == "predator"
    assert monsters[0]["biomes"] == ["crimson_gorge"]
    assert monsters[0]["hp"] == 42
