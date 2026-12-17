"""Validate both crafting menus in the world that will be uploaded."""
import json
import sys
import zipfile
from pathlib import Path


def unpack(raw):
    return next(value for key, value in json.loads(raw).items()
                if key.startswith("minecraft:recipe_"))


with zipfile.ZipFile(sys.argv[1]) as world:
    assert b"recipesunlock\x00" in world.read("level.dat")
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
    with zipfile.ZipFile(sys.argv[1]) as archive:
        for item, tags in [(stone, ["ga:smooth_rock"]),
                           (cobble, ["minecraft:stone_tool_materials", "minecraft:stone_crafting_materials"])]:
            components = json.loads(archive.read(f"{base}/items/{item.replace(':', '_')}.json"))["minecraft:item"]["components"]
            assert components["minecraft:tags"]["tags"] == tags
            assert components["minecraft:block_placer"] == {"block": item, "replace_block_item": True}

# Every stone cell must accept the shared tag independently, including
# all eight furnace slots. A single tagged slot cannot prove mix-and-match.
for name, cells in {
    "stone_axe": 3, "stone_hoe": 2, "stone_pickaxe": 3, "stone_shovel": 1,
    "stone_sword": 2, "furnace": 8, "lever": 1, "personal/lever": 1,
    "dispenser": 7, "piston": 4,
}.items():
    recipe = recipes[name + ".json"]
    group = "stone_tool_materials" if name.startswith("stone_") else "stone_crafting_materials"
    slots = [recipe["key"][c] for row in recipe["pattern"] for c in row if c != " "]
    assert slots.count({"tag": "minecraft:" + group}) == cells, (name, slots)

# Each structural recipe has exactly one permitted ingredient across all cells.
for source, base, shape in [("stone_slab", "stone", "slab"),
                            ("cobblestone_slab", "cobblestone", "slab"),
                            ("cobblestone_stairs", "cobblestone", "stairs")]:
    original = recipes[source + ".json"]
    expected_pattern = ["###"] if shape == "slab" else ["#  ", "## ", "###"]
    assert original["pattern"] == expected_pattern, source
    assert original["key"] == {"#": {"item": "minecraft:" + base}}
    for rock in ("granite", "diorite"):
        material = rock if base == "stone" else "cobbled_" + rock
        piece = material + "_" + shape
        key = "rock_shapes/" + piece + ".json"
        variant = recipes[key]
        assert variant["key"] == {"#": {"item": "ga:" + material}}
        assert variant["result"] == {"item": "ga:" + piece, "count": original["result"]["count"]}
        for field in ("tags", "pattern", "unlock"):
            assert variant[field] == original[field], key
        allowed.add(key)
        counts[0] += 1

for name in ("stone_button stone_pressure_plate repeater personal/stone_button "
             "personal/stone_pressure_plate").split():
    original = recipes[name + ".json"]
    symbol, = [k for k,v in original["key"].items() if v.get("item") == "minecraft:stone"]
    pattern = "".join(original["pattern"])
    for mask in range(1, 1 << pattern.count(symbol)):
        key = f"mixed/mixed_{name.replace('/', '_')}_{mask}.json"
        variant = recipes[key]
        for field in ("tags", "result", "unlock"):
            assert variant[field] == original[field], key
        grid = "".join(variant["pattern"])
        assert grid.replace("Z", symbol) == pattern
        assert variant["key"]["Z"] == {"tag": "ga:smooth_rock"}
        cells = [c for c in grid if c in ("Z", symbol)]
        assert sum(1 << i for i,c in enumerate(cells) if c == "Z") == mask
        allowed.add(key)
        counts[int(name.startswith("personal/"))] += 1
assert counts == [160, 60], counts
for station in ("crafting_table", "beta_crafting"):
    for wood in ("oak", "birch", "spruce"):
        key = f"classic/{station}_{wood}.json"
        assert recipes[key]["tags"] == [station]
        assert recipes[key]["ingredients"] == [{"item": f"minecraft:{wood}_log"}]
        assert recipes[key]["result"] == recipes["logs_to_oak.json"]["result"]
        allowed.add(key)

assert allowed == {key for key, recipe in recipes.items()
                   if {"beta_crafting", "crafting_table"}.intersection(recipe["tags"])}


# A registered recipe can still be absent from the client catalogue.
for key in sorted(allowed):
    recipe = recipes[key]
    for slot in [*recipe.get("key", {}).values(), *recipe.get("ingredients", [])]:
        assert slot.get("item") not in {
            "minecraft:black_dye", "minecraft:blue_dye", "minecraft:brown_dye",
            "minecraft:white_dye", "minecraft:dye"
        }, (key, slot)
        assert slot.get("tag") in {
            None, "minecraft:wool", "minecraft:coals", "ga:classic_logs",
            "ga:smooth_rock", "minecraft:stone_tool_materials", "minecraft:stone_crafting_materials"
        }, (key, slot)
    result = recipe["result"]
    primary = result[0] if isinstance(result, list) else result
    item = primary["item"]
    assert item != "minecraft:barrier", key
    if item == "minecraft:bed":
        assert primary.get("data") == 14, key
    if not item.startswith("minecraft:"):
        assert categories.get(item) in {"items", "nature", "construction", "equipment"}, (key, item)
assert categories["bh:crafting_table"] == "items"
print("Verified 160 table recipes, 60 personal recipes, four oak variants and custom menu categories")
