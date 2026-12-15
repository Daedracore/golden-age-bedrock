"""Prepare the mobile recipe book without changing furnace recipes."""
import json
from pathlib import Path


def prepare_book(files):
    active = set()
    for path, raw in list(files.items()):
        if not path.startswith("recipes/") or not path.endswith(".json"):
            continue
        data = json.loads(raw)
        recipe = next(v for k, v in data.items() if k.startswith("minecraft:recipe_"))
        active.add(recipe["description"]["identifier"])
        if "beta_crafting" not in recipe["tags"]:
            continue
        # Show the full Beta catalogue when the player disables craftable-only.
        recipe["unlock"] = {"context": "AlwaysUnlocked"}
        pattern = recipe.get("pattern", [])
        fits = (len(pattern) <= 2 and all(len(row) <= 2 for row in pattern)
                and len(recipe.get("ingredients", [])) <= 4)
        recipe["tags"] = ["beta_crafting"] + (["crafting_table"] if fits else [])
        files[path] = json.dumps(data).encode()

    # Shadow vanilla crafting identifiers on an unused station. Never replace
    # an upstream recipe that deliberately reuses a vanilla identifier.
    ids = Path(__file__).with_name("vanilla-crafting-ids.txt").read_text().splitlines()
    for i, identifier in enumerate(ids):
        if identifier in active:
            continue
        files[f"recipes/inactive/{i}.json"] = json.dumps({
            "format_version": "1.20.10",
            "minecraft:recipe_shapeless": {
                "description": {"identifier": identifier},
                "tags": ["ga_inactive"],
                "unlock": [{"item": "minecraft:barrier"}],
                "ingredients": [{"item": "minecraft:barrier"}],
                "result": {"item": "minecraft:barrier"}
            }
        }).encode()

    catalogue = {}
    for path, raw in files.items():
        if path.startswith("recipes/") and path.endswith(".json"):
            recipe = next(v for k, v in json.loads(raw).items() if k.startswith("minecraft:recipe_"))
            identifier = recipe["description"]["identifier"]
            assert identifier not in catalogue, identifier
            catalogue[identifier] = recipe["tags"]
            if "crafting_table" in recipe["tags"]:
                assert "beta_crafting" in recipe["tags"], identifier
    assert set(ids) <= catalogue.keys()
    for item in ("bh:logs_to_oak", "bh:stick", "bh:torch", "bh:crafting_table_recipe"):
        assert "crafting_table" in catalogue[item]
    for item in ("minecraft:shield", "minecraft:barrel"):
        assert catalogue[item] == ["ga_inactive"]
