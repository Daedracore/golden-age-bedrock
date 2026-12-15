"""Validate both crafting menus in the world that will be uploaded."""
import json
import sys
import zipfile
from pathlib import Path


def unpack(raw):
    return next(value for key, value in json.loads(raw).items()
                if key.startswith("minecraft:recipe_"))


with zipfile.ZipFile(sys.argv[1]) as world:
    prefix = "behavior_packs/BP/recipes/"
    recipes = {p[len(prefix):]: unpack(world.read(p))
               for p in world.namelist() if p.startswith(prefix) and p.endswith(".json")}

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
assert allowed == {key for key, recipe in recipes.items()
                   if {"beta_crafting", "crafting_table"}.intersection(recipe["tags"])}
print("Verified 143 table recipes, 56 personal recipes and four explicit oak variants")
