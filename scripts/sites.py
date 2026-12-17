"""Small unoccupied landmarks placed by the Overworld generator."""
import json
import struct


def integer(n):
    return struct.pack("<i", n)


def string(s):
    data = s.encode()
    return struct.pack("<H", len(data)) + data


def tag(kind, key, value):
    return bytes([kind]) + string(key) + value


def compound(**fields):
    return b"".join(tag(t, name, value) for name, (t, value) in fields.items()) + b"\0"


def array(kind, entries):
    return bytes([kind]) + integer(len(entries)) + b"".join(entries)


def ints(values):
    return array(3, list(map(integer, values)))


def template(size, blocks):
    # Little-endian Bedrock structure NBT. Unspecified cells preserve the terrain.
    palette = []
    indices = []
    for x in range(size[0]):
        for y in range(size[1]):
            for z in range(size[2]):
                name = blocks.get((x, y, z))
                if name is None:
                    indices.append(-1)
                    continue
                states = {}
                if name.startswith("door_"):
                    states = dict(direction=(3, integer(2)), door_hinge_bit=(1, b"\0"),
                                  open_bit=(1, b"\0"), upper_block_bit=(1, bytes([name == "door_top"])))
                    name = "wooden_door"
                entry = compound(name=(8, string("minecraft:" + name)), states=(10, compound(**states)),
                                 version=(3, integer(0x01133200)))
                if entry not in palette:
                    palette.append(entry)
                indices.append(palette.index(entry))
    data = compound(block_palette=(9, array(10, palette)), block_position_data=(10, compound()))
    layers = array(9, [ints(indices), ints([-1] * len(indices))])
    structure = compound(block_indices=(9, layers), entities=(9, array(10, [])),
                         palette=(10, compound(default=(10, data))))
    return tag(10, "", compound(format_version=(3, integer(1)), size=(9, ints(size)),
                                structure=(10, structure), structure_world_origin=(9, ints([0, 0, 0]))))


def hillside():
    blocks = {}
    for x in range(5):
        for z in range(1, 6):
            blocks[x, 0, z] = "stone"
            blocks[x, 3, z] = "stone"
            for y in (1, 2):
                blocks[x, y, z] = "stone" if x in (0, 4) or z in (1, 5) else "air"
    for y in (1, 2):
        blocks[2, y, 0] = "air"
        for x in (1, 3):
            blocks[x, y, 1] = "cobblestone"
    blocks[2, 0, 0] = "cobblestone"
    blocks[2, 1, 1], blocks[2, 2, 1] = "door_bottom", "door_top"
    blocks[2, 3, 1] = "mossy_cobblestone"
    blocks[1, 1, 4] = "crafting_table"
    blocks[3, 1, 4] = "oak_planks"
    return template((5, 4, 6), blocks)


def add_sites(files):
    # Keep both footprints within their source chunk. Only dry natural blocks
    # can intersect the template. No chest, spawner or fluid is permitted.
    def put(path, kind, data):
        files[path] = json.dumps({"format_version": "1.13.0", "minecraft:" + kind: data}).encode()

    # Disconnect the village assembly at its starting piece. The 1x1x1
    # structure contains only a preserve cell and has no jigsaw connectors.
    empty = template((1, 1, 1), {})
    for biome, count in (("desert", 3), ("plains", 3), ("savanna", 4), ("snowy", 3), ("taiga", 2)):
        names = [f"{biome}_meeting_point_{i}" for i in range(1, count + 1)]
        if biome == "plains":
            names.append("plains_fountain_01")
        for name in names:
            files[f"structures/village/{biome}/town_centers/{name}.mcstructure"] = empty

    files["structures/ga/hillside.mcstructure"] = hillside()
    # An incomplete sill and two unequal jambs around a doorway to nowhere.
    stones = {(0, 1, 2): "cobblestone", (1, 1, 2): "mossy_cobblestone",
              (1, 2, 2): "cobblestone", (1, 3, 2): "cobblestone",
              (3, 1, 2): "cobblestone", (3, 2, 2): "mossy_cobblestone",
              (4, 1, 3): "cobblestone", (4, 1, 4): "mossy_cobblestone"}
    for x, y, z in list(stones):
        stones[x, 0, z] = "cobblestone"
    stones[2, 0, 2] = "mossy_cobblestone"
    files["structures/ga/threshold.mcstructure"] = template((5, 4, 5), stones)
    put("features/hillside.json", "structure_template_feature", {
        "description": {"identifier": "ga:hillside"},
        "structure_name": "ga:hillside", "adjustment_radius": 0, "facing_direction": "south",
        "constraints": {"block_intersection": {"block_allowlist": [
            "minecraft:" + name for name in ("air", "stone", "grass_block", "dirt", "short_grass", "gravel")]}}
    })
    put("features/hill_check.json", "scatter_feature", {
        "description": {"identifier": "ga:hill_check"},
        "places_feature": "ga:hillside",
        "iterations": "v.worldy >= 63 && v.worldy < 117 && "
                      "q.heightmap(v.worldx+2,v.worldz-1) == v.worldy+1 && "
                      "q.heightmap(v.worldx+2,v.worldz+4) >= v.worldy+5 && "
                      "q.heightmap(v.worldx,v.worldz+3) >= v.worldy+4 && "
                      "q.heightmap(v.worldx+4,v.worldz+3) >= v.worldy+4 ? 1 : 0",
        "x": 0, "y": 0, "z": 0
    })
    put("feature_rules/hillside_rule.json", "feature_rules", {
        "description": {"identifier": "ga:hillside_rule", "places_feature": "ga:hill_check"},
        "conditions": {"placement_pass": "final_pass", "minecraft:biome_filter": [
            {"test": "has_biome_tag", "value": "overworld"}]},
        "distribution": {"iterations": 1, "scatter_chance": {"numerator": 1, "denominator": 32},
                         "coordinate_eval_order": "xzy", "x": 6, "z": 5,
                         "y": "q.heightmap(v.worldx+2,v.worldz)-1"}
    })

    put("features/threshold.json", "structure_template_feature", {
        "description": {"identifier": "ga:threshold"},
        "structure_name": "ga:threshold", "adjustment_radius": 0, "facing_direction": "south",
        "constraints": {"grounded": {}, "block_intersection": {"block_allowlist": [
            "minecraft:" + name for name in ("air", "grass_block", "dirt", "short_grass", "stone")]}}
    })
    put("features/level_check.json", "scatter_feature", {
        "description": {"identifier": "ga:level_check"}, "places_feature": "ga:threshold",
        "iterations": "v.worldy >= 64 && v.worldy < 118 && "
                      "q.heightmap(v.worldx,v.worldz+2) == v.worldy+1 && "
                      "q.heightmap(v.worldx+4,v.worldz+2) == v.worldy+1 && "
                      "q.heightmap(v.worldx+4,v.worldz+4) == v.worldy+1 ? 1 : 0",
        "x": 0, "y": 0, "z": 0
    })
    put("feature_rules/threshold_rule.json", "feature_rules", {
        "description": {"identifier": "ga:threshold_rule", "places_feature": "ga:level_check"},
        "conditions": {"placement_pass": "final_pass", "minecraft:biome_filter": [
            {"test": "has_biome_tag", "value": "overworld"}]},
        "distribution": {"iterations": 1, "scatter_chance": {"numerator": 1, "denominator": 384},
                         "coordinate_eval_order": "xzy", "x": 5, "z": 5,
                         "y": "q.heightmap(v.worldx+2,v.worldz+2)-1"}
    })
