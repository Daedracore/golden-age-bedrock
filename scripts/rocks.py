"""Build two stone families from the pack's indexed stone and cobblestone assets."""
import json
import struct
import zlib

# Midtones at gray 127. Compress the pale palette to preserve the brightest edges.
TONES = {"granite": (143, 113, 91), "diorite": (198, 194, 184)}


def palette(png, tone):
    start = png.index(b"PLTE")
    size = struct.unpack_from(">I", png, start - 4)[0]
    end = start + 4 + size
    assert png[25] == 3 and size % 3 == 0
    colors = bytearray()
    for gray in png[start + 4:end:3]:
        for mid in tone:
            slope = min(1, mid / 127, (255 - mid) / 86 if gray > 127 else 1)
            colors.append(min(255, round(mid + (gray - 127) * slope)))
    chunk = b"PLTE" + colors
    return png[:start] + chunk + struct.pack(">I", zlib.crc32(chunk)) + png[end + 4:]


def add_rocks(files, kind):
    def put(path, data):
        files[path] = json.dumps(data).encode()

    if kind == "RP":
        path = "textures/terrain_texture.json"
        atlas = json.loads(files[path])
        for rock, tone in TONES.items():
            for name, base in [(rock, "stone"), ("cobbled_" + rock, "cobblestone")]:
                dest = "textures/blocks/ga_" + name
                atlas["texture_data"]["ga_" + name] = {"textures": dest}
                files[dest + ".png"] = palette(files["textures/blocks/" + base + ".png"], tone)
        put(path, atlas)
        return

    for rock, tone in TONES.items():
        cobble = "cobbled_" + rock
        for name in (rock, cobble):
            loot = f"loot_tables/blocks/ga_{name}.json"
            put("blocks/ga_" + name + ".json", {
                "format_version": "1.26.50", "minecraft:block": {
                    "description": {"identifier": "ga:" + name, "menu_category": {"category": "construction"}},
                    "components": {
                        "minecraft:geometry": {"identifier": "minecraft:geometry.full_block"},
                        "minecraft:material_instances": {"*": {"texture": "ga_" + name, "render_method": "opaque"}},
                        "minecraft:display_name": name.replace("_", " ").title(),
                        "minecraft:map_color": "#%02x%02x%02x" % tone,
                        "minecraft:destructible_by_mining": {"seconds_to_destroy": 1.5 if name == rock else 2},
                        "minecraft:destructible_by_explosion": {"explosion_resistance": 6},
                        "minecraft:sound": {"sound": "stone"},
                        "minecraft:tags": ["stone", "minecraft:is_pickaxe_item_destructible"],
                        "minecraft:loot": loot
                    }}})
            put(loot, {"pools": [{"rolls": 1, "entries": [
                {"type": "item", "name": "ga:" + cobble, "weight": 1, "conditions": [
                    {"condition": "match_tool", "item": "minecraft:" + tool + "_pickaxe"}]}
                for tool in ("wooden", "stone", "iron", "golden", "diamond")]}]})
        put(f"features/{rock}_feature.json", {"format_version": "1.20.0", "minecraft:ore_feature": {
            "description": {"identifier": "minecraft:" + rock + "_feature"}, "count": 13,
            "replace_rules": [{"places_block": "ga:" + rock, "may_replace": ["minecraft:stone"]}]}})
        put(f"recipes/smelt_{rock}.json", {"format_version": "1.20.10", "minecraft:recipe_furnace": {
            "description": {"identifier": "ga:smelt_" + rock}, "tags": ["furnace"],
            "input": "ga:" + cobble, "output": "ga:" + rock}})
        # Clone only actual ingredient slots, never unlock hints or outputs.
        for path, raw in list(files.items()):
            if not path.startswith("recipes/") or not path.endswith(".json"):
                continue
            data = json.loads(raw)
            recipe = data.get("minecraft:recipe_shaped", {})
            if not {"crafting_table", "beta_crafting"}.intersection(recipe.get("tags", [])):
                continue
            changed = False
            for slot in recipe["key"].values():
                if slot.get("item") == "minecraft:stone":
                    variant = rock
                elif slot.get("item") == "minecraft:cobblestone" or slot.get("tag") in (
                        "minecraft:stone_tool_materials", "minecraft:stone_crafting_materials"):
                    variant = cobble
                else:
                    continue
                slot.clear()
                slot["item"] = "ga:" + variant
                changed = True
            if changed:
                suffix = path.removeprefix("recipes/")
                recipe["description"]["identifier"] = "ga:" + rock + "_" + suffix[:-5].replace("/", "_")
                put(f"recipes/{rock}/{suffix}", data)
