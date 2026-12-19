"""Static scoping assertions for the isolated client asset trial."""
import json
from pathlib import Path

from get_reference_client import fetch

root = Path(__file__).resolve().parents[2]
rp = root / "packs/RP"
bp = root / "packs/BP"

def read(path):
    return json.loads(path.read_text(encoding="utf-8"))

identifier = "goldenrock:beta_nether_climate"
dimension = read(bp / "dimensions/beta_nether.json")["minecraft:dimension"]
assert dimension["description"]["identifier"] == "goldenrock:beta_nether"
assert "minecraft:clouds" not in dimension["components"]
assert identifier in json.dumps(dimension["components"]["minecraft:default_biome"])
for path in (bp / "dimensions").glob("*.json"):
    if path.name != "beta_nether.json":
        assert identifier not in path.read_text(encoding="utf-8")

biome = read(rp / "biomes/beta_nether_climate.client_biome.json")["minecraft:client_biome"]
assert biome["description"]["identifier"] == identifier
components = biome["components"]
assert components["minecraft:sky_color"] == {"sky_color": "#180707"}
assert components["minecraft:biome_music"] == {"music_definition": "game"}
pool = read(rp / "sounds/music_definitions.json")["game"]
assert pool == {"event_name": "music.game", "min_delay": 600, "max_delay": 1200}
tracks = read(rp / "sounds/sound_definitions.json")["sound_definitions"]["music.game"]["sounds"]
expected = [f"sounds/music/game/{name}" for name in
            ("calm1", "calm2", "calm3", "hal1", "hal2", "hal3", "hal4",
             "nuance1", "nuance2", "piano1", "piano2", "piano3")]
assert [item["name"] for item in tracks] == expected
# Match the base-game paths against Mojang's published definitions; no audio is fetched.
base_url = ("https://raw.githubusercontent.com/Mojang/bedrock-samples/"
            "8f675ac1018d3c170a8cc1027421275c7867ad2b/resource_pack/sounds/sound_definitions.json")
base_defs = json.loads(fetch(base_url).decode("utf-8-sig"))["sound_definitions"]
base_paths = {sound["name"] if isinstance(sound, dict) else sound
              for definition in base_defs.values()
              for sound in definition.get("sounds", [])
              if isinstance(sound, str) or isinstance(sound, dict) and "name" in sound}
assert set(expected) <= base_paths, sorted(set(expected) - base_paths)
assert not list((rp / "sounds/music/game").glob("*")), "Do not bundle gameplay audio"
print("ALL 12 INHERITED MUSIC PATHS AGREE WITH MOJANG BASE-GAME DEFINITIONS")

fog = read(rp / "fogs/beta_nether_haze.json")["minecraft:fog_settings"]
assert components["minecraft:fog_appearance"]["fog_identifier"] == fog["description"]["identifier"]
assert fog["distance"]["air"] == {"fog_start": 0.18, "fog_end": 0.8,
                                    "fog_color": "#4A1515", "render_distance_type": "render"}
light = read(rp / "lighting/beta_nether_light.json")["minecraft:lighting_settings"]
assert components["minecraft:lighting_identifier"]["lighting_identifier"] == light["description"]["identifier"]
assert light["directional_lights"]["orbital"]["sun"]["illuminance"] == 0
assert light["directional_lights"]["orbital"]["moon"]["illuminance"] == 0
assert light["ambient"]["illuminance"] == 0.08
assert "pbr" not in read(rp / "manifest.json").get("capabilities", [])
print("BETA NETHER CLIENT ASSET SCOPE PASS")
