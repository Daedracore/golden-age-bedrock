"""Build a standalone test world or reusable random-seed iPhone template."""
from pathlib import Path
from world_version import BASE_GAME_VERSION, BASE_GAME_TEXT, enable_test_settings
from atmosphere import check_atmosphere
from sites import add_sites
from purity_assets import check_assets
import hashlib
import json
import os
import secrets
import struct
import sys
import uuid
import zipfile

build = Path("build")
run = int(os.environ.get("GITHUB_RUN_NUMBER", "0"))
attempt = int(os.environ.get("GITHUB_RUN_ATTEMPT", "1"))
version = f"v5.16.{run}" + (f"-r{attempt}" if attempt > 1 else "")
required = sys.argv[1:] == ["--required"]
template = required or sys.argv[1:] == ["--template"]
requested = os.getenv("WORLD_SEED", "").strip()
seed = secrets.randbelow(2**63 - 1) + 1 if requested.lower() in ("", "random") else int(requested)
if not -(2**63) <= seed < 2**63:
    raise ValueError("Use a signed 64-bit integer seed")
name = f"Golden Age {version}"
destination = build / f"Golden-Age-{version}.mcworld"
if template:
    variant = "Required" if required else "Worlds"
    name = f"Golden Age {variant} {version}"
    destination = build / f"Golden-Age-{variant}-{version}.mctemplate"
    seed = 0  # Placeholder. The client selects a seed when creating each world.
fixture = Path("research/device")
experiments = [
    "gametest", "upcoming_creator_features", "experimental_molang_features",
    "experimental_creator_cameras", "data_driven_biomes", "data_driven_items",
    "jigsaw_structures",
]


def text(value):
    data = value.encode()
    return struct.pack("<H", len(data)) + data


def metadata():
    # Fresh metadata only. Never reuse a DB record containing the previous generation seed.
    raw = (fixture / "level.dat").read_bytes()
    data = raw[8:]
    assert len(data) == struct.unpack("<I", raw[4:8])[0]
    assert b"\x04" + text("RandomSeed") + struct.pack("<q", 24680) in data
    version_key = b"\x08" + text("baseGameVersion")
    fixture_version = version_key + text("1.17.0")
    assert data.count(fixture_version) == 1
    data = data.replace(fixture_version, version_key + text(BASE_GAME_TEXT))
    old = b"\x04" + text("RandomSeed") + struct.pack("<q", 24680)
    data = data.replace(old, old[:-8] + struct.pack("<q", seed))
    key = b"\x08" + text("LevelName")
    assert data.count(key) == 1
    start = data.index(key) + len(key)
    size = struct.unpack_from("<H", data, start)[0]
    data = data[:start] + text(name) + data[start + 2 + size:]
    key = b"\x0a" + text("experiments")
    assert data.count(key) == 1
    flags = b"".join(b"\x01" + text(flag) + b"\x01" for flag in experiments)
    data = data.replace(key, key + flags)
    for flag in ("experiments_ever_used", "saved_with_toggled_experiments", "texturePacksRequired"):
        key = b"\x01" + text(flag)
        assert data.count(key + b"\0") == 1, flag
        data = data.replace(key + b"\0", key + b"\1")
    if template:
        flag = b"\x01" + text("isRandomSeedAllowed")
        assert data.count(flag + b"\0") == 1
        data = data.replace(flag + b"\0", flag + b"\1")
    # Only in the diagnostic template. Test whether Bedrock retains the pack
    # lists when the new-world screen cannot edit them.
    if required:
        for field in ("hasLockedBehaviorPack", "hasLockedResourcePack", "isWorldTemplateOptionLocked"):
            flag = b"\x01" + text(field)
            assert data.count(flag + b"\0") == 1
            data = data.replace(flag + b"\0", flag + b"\1")
    data = enable_test_settings(data)
    return raw[:4] + struct.pack("<I", len(data)) + data


with zipfile.ZipFile(build / "Golden-Age-Legacy.mctemplate") as z:
    files = {p: z.read(p) for p in z.namelist()
             if p.startswith(("behavior_packs/", "resource_packs/")) or p == "world_icon.jpeg"}
    if template:
        root = json.loads(z.read("manifest.json"))
        root["header"]["lock_template_options"] = required
        for entry in [root["header"], *root["modules"]]:
            entry["uuid"] = str(uuid.uuid5(uuid.UUID(entry["uuid"]), name))
        files["manifest.json"] = json.dumps(root, indent=2).encode()
        files["texts/languages.json"] = z.read("texts/languages.json")
        description = "Pack activation test with locked options." if required else "Create a fresh Golden Age world with your own seed."
        files["texts/en_US.lang"] = (
            f"pack.name={name}\npack.description={description}\n"
        ).encode()
if not template:
    for item in ("CURRENT", "MANIFEST-000002"):
        files["db/" + item] = (fixture / "db" / item).read_bytes()
    files["db/000003.log"] = b""
files["level.dat"] = metadata()
files["levelname.txt"] = name.encode()
# Keep trial terrain out of the normal template and add-on.
for source in Path("research/terrain/erosion").glob("*/*.json"):
    target = f"behavior_packs/BP/{source.parent.name}/{source.name}"
    assert target not in files, target
    json.loads(source.read_bytes())
    files[target] = source.read_bytes()
ids = set()
for kind, label in (("RP", "resource"), ("BP", "behavior")):
    path = f"{label}_packs/{kind}/manifest.json"
    manifest = json.loads(files[path])
    for entry in [manifest["header"], *manifest["modules"]]:
        entry["uuid"] = str(uuid.uuid5(uuid.UUID(entry["uuid"]), name))
        assert entry["uuid"] not in ids
        ids.add(entry["uuid"])
    header = manifest["header"]
    header["name"] = f"{name} {kind}"
    if kind == "RP":
        resource = header
    else:
        link = next(d for d in manifest["dependencies"] if "uuid" in d)
        link.update(uuid=resource["uuid"], version=resource["version"])
        assert "behavior_packs/BP/scripts/main.js" in files
    files[path] = json.dumps(manifest, indent=2).encode()
    files[f"world_{label}_packs.json"] = json.dumps([
        dict(pack_id=header["uuid"], version=header["version"])
    ]).encode()

files["resource_packs/RP/texts/languages.json"] = b'["en_US"]'
files["resource_packs/RP/texts/en_US.lang"] += b"\nga.device.active=Resources ON\n"
entry = "behavior_packs/BP/scripts/main.js"
files[entry] += f"""
import {{ world as testWorld, system as testSystem }} from "@minecraft/server";
console.warn("{name} initialized");
testWorld.afterEvents.playerSpawn.subscribe((event) => {{
    if (!event.initialSpawn) return;
    const player = event.player;
    testSystem.runTimeout(() => {{
        if (!player.isValid) return;
        const range = testWorld.getDimension("overworld").heightRange;
        player.onScreenDisplay.setTitle("{name}", {{
            subtitle: {{rawtext: [{{text:"Scripts ON | "}}, {{translate:"ga.device.active"}},
                {{text:" | Y " + range.min + " to " + (range.max - 1)}}]}},
            fadeInDuration: 5, stayDuration: 120, fadeOutDuration: 20
        }});
    }}, 40);
}});
""".encode()

with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as z:
    for path, data in sorted(files.items()):
        z.writestr(path, data)
with zipfile.ZipFile(destination) as z:
    check_atmosphere(z)
    check_assets(z)
    level = z.read("level.dat")
    assert struct.unpack_from("<I", level, 4)[0] == len(level) - 8
    for setting in ("commandsEnabled", "cheatsEnabled", "showcoordinates"):
        assert level.count(b"\x01" + text(setting) + b"\x01") == 1, setting
    bp, rp = "behavior_packs/BP/", "resource_packs/RP/"
    landmarks = {}
    add_sites(landmarks)
    for path, content in landmarks.items():
        assert z.read(bp + path) == content, path
    assert b"./world/archive.js" in z.read(bp + "scripts/main.js")
    dimension = json.loads(z.read(bp + "dimensions/archive.json"))["minecraft:dimension"]
    assert dimension["description"]["identifier"].encode() in z.read(bp + "scripts/world/archive.js")
    book = json.loads(z.read(bp + "blocks/ga_ancient_book.json"))["minecraft:block"]["components"]
    texture = book["minecraft:material_instances"]["*"]["texture"]
    atlas = json.loads(z.read(rp + "textures/terrain_texture.json"))
    assert z.read(rp + atlas["texture_data"][texture]["textures"] + ".png").startswith(b"\x89PNG")
    assert z.read(bp + book["minecraft:loot"])
    model = json.loads(z.read(rp + "models/blocks/ga_ancient_book.geo.json"))
    assert model["minecraft:geometry"][0]["description"]["identifier"] == book["minecraft:geometry"]["identifier"]

    assert b"\x08" + text("baseGameVersion") + text(BASE_GAME_TEXT) in z.read("level.dat")
    if template:
        assert json.loads(z.read("manifest.json"))["header"]["base_game_version"] == BASE_GAME_VERSION
    # Desert village materials must not ship the upstream empty texture.
    for path in z.namelist():
        if path.startswith(("resource_packs/RP/textures/blocks/hardened_clay",
                            "resource_packs/RP/textures/blocks/glazed_terracotta_")):
            assert hashlib.sha256(z.read(path)).hexdigest() != "0894a75c00952d88e5292fbf0e5ae7fd71d00c5533b5f51f1fe69c20e564c6a2", path
    assert z.testzip() is None and ("manifest.json" in z.namelist()) == template
    if template:
        assert root["header"]["allow_random_seed"] and root["header"]["lock_template_options"] == required
        assert not any(p.startswith("db/") for p in z.namelist())
    for kind, label in (("BP", "behavior"), ("RP", "resource")):
        header = json.loads(z.read(f"{label}_packs/{kind}/manifest.json"))["header"]
        assert json.loads(z.read(f"world_{label}_packs.json")) == [
            dict(pack_id=header["uuid"], version=header["version"])]
print(destination, name, "seed", seed, experiments)
if os.getenv("GITHUB_OUTPUT"):
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print(f"{'template' if template else 'world'}={destination}", file=output)
