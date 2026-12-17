"""Resolve local artwork and give surviving settlements sparse, era-safe loot."""
import hashlib
import json

BLANK = "0894a75c00952d88e5292fbf0e5ae7fd71d00c5533b5f51f1fe69c20e564c6a2"
ICONS = ("apple", "apple_golden", "bow_standby", "bread", "cookie",
         "porkchop_cooked", "porkchop_raw")
TERRAIN = "textures/terrain_texture.json"
ITEMS = "textures/item_texture.json"


def abandoned(path):
    return path.startswith(("loot_tables/chests/village/", "loot_tables/chests/village_")) or path in {
        "loot_tables/chests/pillager_outpost.json", "loot_tables/chests/woodland_mansion.json"
    }


def remnants(path):
    # One roll. Three fifths of chests are empty, the rest hold one trace.
    if "mansion" in path or "temple" in path or "cartographer" in path:
        traces = ("paper", "book", "feather", "ink_sac")
    elif "outpost" in path or "fletcher" in path:
        traces = ("arrow", "flint", "string", "feather")
    elif "smith" in path or "armorer" in path or "mason" in path:
        traces = ("coal", "stick", "flint", "iron_ingot")
    else:
        traces = ("wheat", "string", "bowl", "bread")
    entries = [{"type": "empty", "weight": 6}]
    entries.extend({"type": "item", "name": "minecraft:" + name, "weight": 1} for name in traces)
    return {"pools": [{"rolls": 1, "entries": entries}]}


def paths(entry):
    values = entry["textures"]
    for value in values if isinstance(values, list) else [values]:
        yield value if isinstance(value, str) else value["path"]


def prepare_assets(files, kind):
    if kind == "BP":
        for path in files:
            if abandoned(path) and path.endswith(".json"):
                files[path] = json.dumps(remnants(path)).encode()
        return

    for path in list(files):
        if path.startswith(("textures/blocks/ancient_debris_", "textures/blocks/azalea_leaves",
                            "textures/blocks/calibrated_sculk_sensor_", "textures/blocks/sculk",
                            "textures/blocks/mangrove_roots_", "textures/blocks/muddy_mangrove_roots_",
                            "textures/blocks/powder_snow.")):
            if hashlib.sha256(files[path]).hexdigest() == BLANK:
                del files[path]

    items = json.loads(files[ITEMS])
    for icon in ICONS:
        items["texture_data"][icon] = {"textures": "textures/items/" + icon}
    files[ITEMS] = json.dumps(items).encode()

    terrain = json.loads(files[TERRAIN])
    atlas = terrain["texture_data"]
    atlas["spruce_leaves_carried"]["textures"] = [
        "textures/blocks/leaves_spruce", "textures/blocks/leaves_spruce_opaque"]
    # Leave unbundled plant overrides to the base game, including their atlas metadata.
    for key, entry in list(atlas.items()):
        if any(path + ".png" not in files and path + ".tga" not in files for path in paths(entry)):
            del atlas[key]
    files[TERRAIN] = json.dumps(terrain).encode()


def check_assets(world):
    rp, bp = "resource_packs/RP/", "behavior_packs/BP/"
    names = set(world.namelist())
    terrain, items = [json.loads(world.read(rp + path))["texture_data"] for path in (TERRAIN, ITEMS)]
    for key, entry in terrain.items():
        for path in paths(entry):
            assert any(rp + path + ext in names for ext in (".png", ".tga")), (key, path)
    assert "spruce_leaves_carried" in terrain
    for icon in ICONS:
        path = items[icon]["textures"]
        assert world.read(rp + path + ".png").startswith(b"\x89PNG"), icon
    for name in names:
        if name.startswith(bp + "blocks/") and name.endswith(".json"):
            block = json.loads(world.read(name))["minecraft:block"]
            for part in [block, *block.get("permutations", [])]:
                for face in part.get("components", {}).get("minecraft:material_instances", {}).values():
                    if "texture" in face:
                        path = terrain[face["texture"]]["textures"]
                        assert hashlib.sha256(world.read(rp + path + ".png")).hexdigest() != BLANK, name
    sites = [name[len(bp):] for name in names if name.startswith(bp) and abandoned(name[len(bp):]) and name.endswith(".json")]
    assert len(sites) >= 19
    for path in sites:
        assert json.loads(world.read(bp + path)) == remnants(path), path
