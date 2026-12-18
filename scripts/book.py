"""Build independent Bedrock recipe lists for the personal grid and Beta table."""
import json
from copy import deepcopy
from pathlib import Path

# Historical Bedrock dye metadata, including the original dye sources.
DYES = {
    0: "ink_sac", 1: "red_dye", 2: "green_dye", 3: "cocoa_beans",
    4: "lapis_lazuli", 5: "purple_dye", 6: "cyan_dye", 7: "light_gray_dye",
    8: "gray_dye", 9: "pink_dye", 10: "lime_dye", 11: "yellow_dye",
    12: "light_blue_dye", 13: "magenta_dye", 14: "orange_dye",
    15: "bone_meal", 18: "lapis_lazuli",
}
CLASSIC_DYES = {
    "minecraft:black_dye": "minecraft:ink_sac",
    "minecraft:blue_dye": "minecraft:lapis_lazuli",
    "minecraft:brown_dye": "minecraft:cocoa_beans",
    "minecraft:white_dye": "minecraft:bone_meal",
}
PERSONAL = "crafting_table"
TABLE = "beta_crafting"


def normalize(slot):
    item = slot.get("item")
    if not item:
        return
    if ":" not in item:
        item = "minecraft:" + item
    if item == "minecraft:dye":
        item = "minecraft:" + DYES[slot.pop("data")]
    if item in ("minecraft:planks", "minecraft:wool"):
        del slot["item"]
        slot["tag"] = item
    else:
        slot["item"] = item


def fits_grid(recipe):
    pattern = recipe.get("pattern", [])
    return (len(pattern) <= 2 and all(len(row) <= 2 for row in pattern)
            and sum(i.get("count", 1) for i in recipe.get("ingredients", [])) <= 4)


def prepare_book(files):
    for species in ("oak", "birch", "spruce"):
        path = f"items/{species}_log.json"
        item = json.loads(files[path])
        item["minecraft:item"]["components"]["minecraft:tags"]["tags"].append("ga:classic_logs")
        files[path] = json.dumps(item).encode()
    active = set()
    expected = {}
    for path, raw in list(files.items()):
        if not path.startswith("recipes/") or not path.endswith(".json"):
            continue
        data = json.loads(raw)
        kind = next(k for k in data if k.startswith("minecraft:recipe_"))
        recipe = data[kind]
        identifier = recipe["description"]["identifier"]
        active.add(identifier)
        if TABLE not in recipe["tags"]:
            continue
        name = Path(path).stem
        result = recipe["result"]
        for slot in [*recipe.get("key", {}).values(), *recipe.get("ingredients", []),
                     *(result if isinstance(result, list) else [result])]:
            normalize(slot)
        # Keep modern dyes, woods and eggs out of cycling ingredient previews.
        for slot in [*recipe.get("key", {}).values(), *recipe.get("ingredients", [])]:
            if slot.get("item") in CLASSIC_DYES:
                slot["item"] = CLASSIC_DYES[slot["item"]]
            tag = slot.get("tag")
            if tag == "minecraft:logs":
                slot["tag"] = "ga:classic_logs"
            if tag in ("minecraft:planks", "minecraft:egg"):
                slot.clear()
                slot["item"] = "minecraft:oak_planks" if tag == "minecraft:planks" else "minecraft:egg"
        # Old block orientation metadata is not a distinct inventory variant.
        for output in result if isinstance(result, list) else [result]:
            if output["item"] in {"minecraft:lit_pumpkin", "minecraft:dispenser",
                                  "minecraft:piston", "minecraft:sticky_piston"}:
                output.pop("data", None)
        recipe["unlock"] = {"context": "AlwaysUnlocked"}
        recipe["tags"] = [TABLE]
        files[path] = json.dumps(data).encode()
        expected[identifier] = TABLE
        if not fits_grid(recipe):
            continue

        personal = deepcopy(data)
        entry = personal[kind]
        entry["tags"] = [PERSONAL]
        entry_id = "ga:inventory_" + name
        personal_path = f"recipes/personal/{name}.json"
        if name == "crafting_table_bh":
            entry_id = "minecraft:WorkBench_recipeId"
            personal_path = "recipes/crafting_table.json"
        entry["description"]["identifier"] = entry_id
        files[personal_path] = json.dumps(personal).encode()
        active.add(entry_id)
        expected[entry_id] = PERSONAL

        if name == "logs_to_oak":
            for station in (PERSONAL, TABLE):
                for wood in ("oak", "birch", "spruce"):
                    alias = deepcopy(data)
                    variant = alias[kind]
                    alias_id = f"ga:{station}_{wood}_log"
                    variant["description"]["identifier"] = alias_id
                    variant["tags"] = [station]
                    variant["ingredients"] = [{"item": f"minecraft:{wood}_log"}]
                    files[f"recipes/classic/{station}_{wood}.json"] = json.dumps(alias).encode()
                    expected[alias_id] = station
                    active.add(alias_id)

        # Keep the starter IDs recognized by the mobile recipe book.
        if name in ("stick", "crafting_table_bh"):
            for station in (PERSONAL, TABLE):
                oak = deepcopy(data)
                variant = oak[kind]
                variant["tags"] = [station]
                variant["key"] = {"A": {"item": "minecraft:oak_planks"}}
                variant["priority"] = 20
                oak_id = f"ga:{station}_{name}_oak"
                target = f"recipes/oak/{station}_{name}.json"
                if station == PERSONAL:
                    if name == "stick":
                        oak_id = "minecraft:stick"
                    else:
                        oak_id = "minecraft:WorkBench_recipeId_from_oak"
                        target = "recipes/crafting_table_default.json"
                variant["description"]["identifier"] = oak_id
                files[target] = json.dumps(oak).encode()
                active.add(oak_id)
                expected[oak_id] = station

    # Keep unrelated vanilla crafting IDs on an unused station.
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
            if {PERSONAL, TABLE}.intersection(recipe["tags"]):
                assert recipe["tags"] == [expected[identifier]], identifier
                assert recipe["tags"] != [PERSONAL] or fits_grid(recipe)
    assert set(ids) <= catalogue.keys()
    for identifier, station in expected.items():
        assert catalogue[identifier] == [station]
    for item in ("minecraft:shield", "minecraft:barrel"):
        assert catalogue[item] == ["ga_inactive"]
