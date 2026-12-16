"""Build a standalone test world or reusable random-seed iPhone template."""
from pathlib import Path
from atmosphere import check_atmosphere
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
template = sys.argv[1:] == ["--template"]
requested = os.getenv("WORLD_SEED", "").strip()
seed = secrets.randbelow(2**63 - 1) + 1 if requested.lower() in ("", "random") else int(requested)
if not -(2**63) <= seed < 2**63:
    raise ValueError("Use a signed 64-bit integer seed")
name = f"Golden Age {version}"
destination = build / f"Golden-Age-{version}.mcworld"
if template:
    name = f"Golden Age Worlds {version}"
    destination = build / f"Golden-Age-Worlds-{version}.mctemplate"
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
    assert b"\x08" + text("baseGameVersion") + text("1.17.0") in data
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
    return raw[:4] + struct.pack("<I", len(data)) + data


with zipfile.ZipFile(build / "Golden-Age-Legacy.mctemplate") as z:
    files = {p: z.read(p) for p in z.namelist()
             if p.startswith(("behavior_packs/", "resource_packs/")) or p == "world_icon.jpeg"}
    if template:
        root = json.loads(z.read("manifest.json"))
        for entry in [root["header"], *root["modules"]]:
            entry["uuid"] = str(uuid.uuid5(uuid.UUID(entry["uuid"]), name))
        root["dependencies"] = []
        files["texts/languages.json"] = z.read("texts/languages.json")
        files["texts/en_US.lang"] = (
            f"pack.name={name}\npack.description=Create a fresh Golden Age world with your own seed.\n"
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
# Only vary the template. Keep the known working standalone layout.
folders = {"BP": "BP", "RP": "RP"}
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
    if template:
        token = header["uuid"][:8]
        folders[kind] = f"{kind}_{token}"
        header["name"] = f"{kind} {token} Golden Age {version}"
    if kind == "RP":
        resource = header
    else:
        link = next(d for d in manifest["dependencies"] if "uuid" in d)
        link.update(uuid=resource["uuid"], version=resource["version"])
        assert "behavior_packs/BP/scripts/main.js" in files
    if template:
        # Test whether the iOS template importer resolves required packs at
        # creation time. Keep both world activation lists for the saved world.
        root["dependencies"].append(dict(uuid=header["uuid"], version=header["version"]))
    files[path] = json.dumps(manifest, indent=2).encode()
    files[f"world_{label}_packs.json"] = json.dumps([
        dict(pack_id=header["uuid"], version=header["version"])
    ]).encode()

if template:
    files["manifest.json"] = json.dumps(root, indent=2).encode()

files["resource_packs/RP/texts/languages.json"] = b'["en_US"]'
resource_key = "ga.resources." + resource["uuid"]
files["resource_packs/RP/texts/en_US.lang"] += f"\n{resource_key}=Resources ON\n".encode()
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
            subtitle: {{rawtext: [{{text:"Scripts ON | "}}, {{translate:"{resource_key}"}},
                {{text:" | Y " + range.min + " to " + (range.max - 1)}}]}},
            fadeInDuration: 5, stayDuration: 120, fadeOutDuration: 20
        }});
    }}, 40);
}});
""".encode()

with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as z:
    for path, data in sorted(files.items()):
        parts = path.split("/", 2)
        if parts[0] in ("resource_packs", "behavior_packs"):
            parts[1] = folders[parts[1]]
        z.writestr("/".join(parts), data)
with zipfile.ZipFile(destination) as z:
    check_atmosphere(z, folders["RP"])
    assert z.testzip() is None and ("manifest.json" in z.namelist()) == template
    if template:
        assert root["header"]["allow_random_seed"] and not root["header"]["lock_template_options"]
        assert not any(p.startswith("db/") for p in z.namelist())
        required = json.loads(z.read("manifest.json"))["dependencies"]
        assert len(required) == 2
    for kind, label in (("BP", "behavior"), ("RP", "resource")):
        header = json.loads(z.read(f"{label}_packs/{folders[kind]}/manifest.json"))["header"]
        if template:
            assert dict(uuid=header["uuid"], version=header["version"]) in required
        assert json.loads(z.read(f"world_{label}_packs.json")) == [
            dict(pack_id=header["uuid"], version=header["version"])]
print(destination, name, "seed", seed, experiments)
if os.getenv("GITHUB_OUTPUT"):
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print(f"{'template' if template else 'world'}={destination}", file=output)
