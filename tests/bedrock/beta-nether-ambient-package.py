"""Pin the only intended difference in the Nether ambient A/B packages."""
import io
import json
import sys
from zipfile import ZipFile

RP = "Golden-Age-RP.mcpack"
BP = "Golden-Age-BP.mcpack"
LIGHT = "lighting/beta_nether_light.json"
MANIFEST = "manifest.json"
MUSIC = "sounds/music_definitions.json"


def entries(pack):
    with ZipFile(io.BytesIO(pack)) as z:
        assert z.testzip() is None
        return {name: z.read(name) for name in z.namelist()}


with ZipFile(sys.argv[1]) as control, ZipFile(sys.argv[2]) as candidate:
    assert entries(control.read(BP)) == entries(candidate.read(BP)), "No gameplay or spawn rules may change"
    a, b = entries(control.read(RP)), entries(candidate.read(RP))
    assert a.keys() == b.keys()
    assert {name for name in a if a[name] != b[name]} == {LIGHT, MANIFEST}
    first, second = json.loads(a[MANIFEST]), json.loads(b[MANIFEST])
    assert "pbr" not in first.get("capabilities", [])
    assert second.pop("capabilities") == ["pbr"]
    assert first == second
    first = json.loads(a[LIGHT])["minecraft:lighting_settings"]
    second = json.loads(b[LIGHT])["minecraft:lighting_settings"]
    assert first.pop("ambient") == {"illuminance": 0.02, "color": "#D48981"}
    assert second.pop("ambient") == {"illuminance": 0.5, "color": "#FFFFFF"}
    assert first == second
    assert all(second["directional_lights"]["orbital"][kind]["illuminance"] == 0 for kind in ("sun", "moon"))
    assert json.loads(b[MUSIC])["goldenrock_beta_nether"]["event_name"] == "music.game.nether_wastes"
    light_id = second["description"]["identifier"]
    clients = [name for name, value in b.items() if name.endswith(".client_biome.json") and light_id.encode() in value]
    assert clients == ["biomes/beta_nether_climate.client_biome.json"]
    print("AMBIENT PACKAGE PASS: one biome light + preview PBR only; gameplay, fog, modern music unchanged")
