"""Validate both crafting menus in the world that will be uploaded."""
import json
import sys
import zipfile
from pathlib import Path


def unpack(raw):
    return next(value for key, value in json.loads(raw).items()
                if key.startswith("minecraft:recipe_"))


with zipfile.ZipFile(sys.argv[1]) as world:
    manifest, = [path for path in world.namelist()
                 if Path(path).match("behavior_packs/*/manifest.json")]
    base = str(Path(manifest).parent)
    prefix = f"{base}/recipes/"
    recipes = {p[len(prefix):]: unpack(world.read(p))
               for p in world.namelist() if p.startswith(prefix) and p.endswith(".json")}

    categories = {}
    for kind in ("block", "item"):
        for path in world.namelist():
            if path.startswith(f"{base}/{kind}s/") and path.endswith(".json"):
                desc = json.loads(world.read(path))["minecraft:" + kind]["description"]
                categories[desc["identifier"]] = desc.get("menu_category", {}).get("category")

allowed = set()
counts = [0, 0]
for path in Path("packs/BP/recipes").glob("*.json"):
    source = unpack(path.read_bytes())
    if "beta_crafting" not in source["tags"]:
        continue
    table = recipes[path.name]
    assert table["tags"] == ["beta_crafting"], path
    assert table["unlock"] == {"context": "AlwaysUnlocked"}, path
    assert source.get("pattern") == table.get("pattern"), path
    pattern = source.get("pattern", [])
    if pattern:
        assert set("".join(pattern)) - {" "} == set(table["key"]), path
        assert max(map(len, pattern)) <= 3 and len(pattern) <= 3
    allowed.add(path.name)
    counts[0] += 1
    if len(pattern) > 2 or any(len(row) > 2 for row in pattern):
        continue
    if sum(i.get("count", 1) for i in source.get("ingredients", [])) > 4:
        continue
    key = "crafting_table.json" if path.stem == "crafting_table_bh" else "personal/" + path.name
    grid = recipes[key]
    assert grid["tags"] == ["crafting_table"], key
    for field in ("pattern", "key", "ingredients", "result", "unlock"):
        assert grid.get(field) == table.get(field), (key, field)
    allowed.add(key)
    counts[1] += 1

for station in ("crafting_table", "beta_crafting"):
    for name, pattern, result, count in (
        ("crafting_table_bh", ["AA", "AA"], "bh:crafting_table", 1),
        ("stick", ["A", "A"], "minecraft:stick", 4),
    ):
        key = f"oak/{station}_{name}.json"
        if station == "crafting_table" and name == "crafting_table_bh":
            key = "crafting_table_default.json"
        oak = recipes[key]
        assert oak["tags"] == [station] and oak["pattern"] == pattern
        assert oak["key"] == {"A": {"item": "minecraft:oak_planks"}}
        assert oak["result"]["item"] == result and oak["result"].get("count", 1) == count
        allowed.add(key)

assert counts == [143, 56], counts
for rock in ("granite", "diorite"):
    stone = "ga:" + rock
    cobble = "ga:cobbled_" + rock
    assert categories[stone] == categories[cobble] == "construction"
    smelt = recipes[f"smelt_{rock}.json"]
    assert (smelt["input"], smelt["output"], smelt["tags"]) == (cobble, stone, ["furnace"])
    for material, names in [
        (stone, "stone_slab stone_button stone_pressure_plate repeater"),
        (cobble, "stone_axe stone_hoe stone_pickaxe stone_shovel stone_sword furnace lever dispenser piston cobblestone_stairs cobblestone_slab"),
    ]:
        for name in names.split():
            for prefix in ("", "personal/"):
                original = f"{prefix}{name}.json"
                if original not in allowed:
                    continue
                key = f"{rock}/{original}"
                variant = recipes[key]
                for field in ("pattern", "tags", "result", "unlock"):
                    assert variant[field] == recipes[original][field], (key, field)
                assert {"item": material} in variant["key"].values(), key
                allowed.add(key)
                counts[int(bool(prefix))] += 1
assert counts == [173, 62], counts
assert allowed == {key for key, recipe in recipes.items()
                   if {"beta_crafting", "crafting_table"}.intersection(recipe["tags"])}


# A registered recipe can still be absent from the client catalogue.
for key in sorted(allowed):
    result = recipes[key]["result"]
    primary = result[0] if isinstance(result, list) else result
    item = primary["item"]
    if not item.startswith("minecraft:"):
        assert categories.get(item) in {"items", "nature", "construction", "equipment"}, (key, item)
assert categories["bh:crafting_table"] == "items"
print("Verified 173 table recipes, 62 personal recipes, four oak variants and custom menu categories")
