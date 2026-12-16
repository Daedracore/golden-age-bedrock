"""Resource pack v2 subpacks. Keep Classic last for equal-tier auto-selection."""
import json

FOG = "fogs/classic_water_default_fog.json"
PRESETS = {
    "clear": ("Clear horizon", (32, 128, "#ABC9FF"), (10, 64, "#8899AA")),
    "mist": ("Extra foggy", (8, 40, "#B9CDE4"), (4, 24, "#8694A5")),
    "dark": ("Darker atmosphere", (12, 56, "#65758D"), (5, 32, "#495569")),
    "classic": ("Classic fog", None, None),
}


def add_atmosphere(files, manifest):
    manifest["subpacks"] = []
    for folder, (label, air, weather) in PRESETS.items():
        manifest["subpacks"].append(dict(folder_name=folder, name=label, memory_tier=1))
        data = json.loads(files[FOG])
        distance = data["minecraft:fog_settings"]["distance"]
        for medium, values in (("air", air), ("weather", weather)):
            if values:
                start, end, color = values
                distance[medium].update(fog_start=start, fog_end=end, fog_color=color,
                                        render_distance_type="fixed")
        files[f"subpacks/{folder}/{FOG}"] = json.dumps(data, indent=2).encode()


def check_atmosphere(archive, folder_name):
    prefix = f"resource_packs/{folder_name}/"
    manifest = json.loads(archive.read(prefix + "manifest.json"))
    folders = [p["folder_name"] for p in manifest["subpacks"]]
    assert folders == list(PRESETS) and folders[-1] == "classic"
    base = json.loads(archive.read(prefix + FOG))
    horizons = set()
    for folder in folders:
        fog = json.loads(archive.read(prefix + f"subpacks/{folder}/" + FOG))
        distance = fog["minecraft:fog_settings"]["distance"]
        horizons.add(distance["air"]["fog_end"])
        if folder == "classic":
            assert fog == base
        for medium in ("air", "weather"):
            assert 0 <= distance[medium]["fog_start"] < distance[medium]["fog_end"]
            distance[medium] = base["minecraft:fog_settings"]["distance"][medium]
        assert fog == base
    assert len(horizons) == len(PRESETS)
