"""Emit survival-oriented Beta item pools for legacy Bedrock structure paths."""
import json
from pathlib import Path

out = Path(__file__).resolve().parents[1] / "packs/BP/loot_tables/chests"
(out / "village").mkdir(exist_ok=True, parents=True)


def table(names, rolls, items):
    entries = []
    for name, weight, count in items:
        item = dict(type="item", name="minecraft:" + name, weight=weight)
        if count > 1:
            item["functions"] = [dict(function="set_count", count=dict(min=1, max=count))]
        entries.append(item)
    payload = dict(pools=[dict(rolls=dict(min=rolls[0], max=rolls[1]), entries=entries)])
    for name in names.split():
        (out / (name + ".json")).write_text(json.dumps(payload, indent=2) + "\n")


food = [("bread", 8, 2), ("wheat", 6, 4), ("apple", 3, 2)]
mine = [("coal", 9, 6), ("iron_ingot", 6, 3), ("torch", 7, 8)]
rare = [("gold_ingot", 3, 2), ("diamond", 1, 1)]
table("monster_room simple_dungeon", (4, 8), [
    ("saddle", 40, 1), ("iron_ingot", 40, 4), ("bread", 40, 1), ("wheat", 40, 4),
    ("gunpowder", 40, 4), ("string", 40, 4), ("bucket", 40, 1), ("golden_apple", 1, 1),
    ("redstone", 20, 4), ("music_disc_13", 2, 1), ("music_disc_cat", 2, 1)])
table("abandoned_mineshaft", (3, 6), mine + rare + [
    ("rail", 10, 8), ("iron_pickaxe", 2, 1), ("redstone", 4, 4), ("bread", 5, 1)])
table("desert_pyramid jungle_temple stronghold_crossing stronghold_corridor ruined_portal "
      "woodland_mansion pillager_outpost", (2, 5), mine + rare + [
    ("bone", 6, 5), ("arrow", 5, 6), ("string", 5, 4)])
table("stronghold_library", (3, 6), [("book", 5, 3), ("paper", 7, 5), ("compass", 1, 1)])
table("shipwreck shipwrecktreasure buriedtreasure underwater_ruin_big underwater_ruin_small",
      (3, 5), rare + [("iron_ingot", 7, 4), ("compass", 2, 1), ("paper", 6, 4), ("coal", 6, 5)])
table("village_blacksmith village/village_armorer village/village_weaponsmith village/village_toolsmith",
      (2, 4), mine + [("iron_pickaxe", 2, 1), ("bucket", 2, 1), ("bread", 4, 1)])
table("shipwrecksupply igloo_chest village_two_room_house " + " ".join(
    "village/village_" + s for s in "butcher cartographer desert_house fletcher mason plains_house "
    "savanna_house shepherd snowy_house taiga_house tannery temple".split()),
    (2, 4), food + [("stick", 4, 4), ("leather", 2, 2), ("white_wool", 1, 2)])
