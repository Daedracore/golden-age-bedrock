"""Require identical, complete retail packs in all three v1 import formats."""

from io import BytesIO
from pathlib import Path
import hashlib
import json
import struct
from zipfile import ZipFile

from nether_preview_packaging import RETAIL_IDS, release_version, pack_archive_name


def entries(archive):
    assert archive.testzip() is None
    names = archive.namelist()
    assert len(names) == len(set(names)), "Duplicate archive members"
    return {name: archive.read(name) for name in names}


def header(pack):
    return json.loads(pack["manifest.json"])["header"]


def verify(root):
    label, version = release_version()
    stem = f"Goldenrock-{label}"
    files = [root / f"{stem}{suffix}" for suffix in
             (".mcaddon", "-New-World.mctemplate", "-Prebuilt.mcworld")]
    products = []
    for file in files:
        with ZipFile(file) as archive:
            products.append(entries(archive))
    addon, template, ready = products
    stack = {}
    for kind, scope in (("BP", "behavior"), ("RP", "resource")):
        with ZipFile(BytesIO(addon[pack_archive_name(kind)])) as archive:
            pack = stack[kind] = entries(archive)
        manifest = json.loads(pack["manifest.json"])
        assert header(pack)["uuid"] == RETAIL_IDS[kind]
        assert header(pack)["name"] == f"Goldenrock {label} {kind}"
        assert all(obj["version"] == version for obj in (header(pack), *manifest["modules"]))
        assert pack["pack_icon.png"] == Path(f"packs/{kind}/pack_icon.png").read_bytes()
        for world in (template, ready):
            links = json.loads(world[f"world_{scope}_packs.json"])
            assert links == [{"pack_id": RETAIL_IDS[kind], "version": version}]
            prefix = f"{scope}_packs/{kind}/"
            embedded = {name.removeprefix(prefix): data for name, data in world.items() if name.startswith(prefix)}
            assert embedded == pack, f"Stale or different {kind} inside world"
        assert not any("/grwalk/" in name or "/grbake/" in name for name in pack)
        assert all(dep.get("module_name") != "@minecraft/server-gametest" for dep in manifest.get("dependencies", []))
    bp = stack["BP"]
    welcome = bp["scripts/player/welcome.js"]
    assert b"Goldenrock" in welcome and b"Golden Age" not in welcome
    assert f'VERSION: "{label.removeprefix("v")}"'.encode() in welcome
    assert {"dimensions/beta_nether.json", "blocks/beta_portal.json",
            "scripts/world/beta-nether/index.js", "scripts/world/beta-nether/portal-controller.js"} <= bp.keys()
    assert "beta_live" in "\n".join(name for name in bp if name.startswith("dimensions/"))
    assert b'import "./world/beta-nether/index.js"' in bp["scripts/main.js"]
    assert b'"_n2"' in bp["scripts/world/beta-nether/nether-visual-lab.js"]
    assert {"fogs/beta_nether_haze.json", "textures/ui/nether_classic_white.png"} <= stack["RP"].keys()
    dependency = next(row for row in json.loads(bp["manifest.json"])["dependencies"] if "uuid" in row)
    assert dependency == {"uuid": RETAIL_IDS["RP"], "version": version}
    manifest = json.loads(template["manifest.json"])
    assert manifest["header"]["name"] == f"Goldenrock {label} - New World"
    assert manifest["header"]["version"] == version and manifest["header"]["allow_random_seed"]
    assert not any(name.startswith("db/") for name in template)
    assert "db/CURRENT" in ready and f'db/{ready["db/CURRENT"].decode().strip()}' in ready
    for world in (template, ready):
        seed_tag = b"\x04\x0a\x00RandomSeed"
        raw = world["level.dat"]
        start = raw.index(seed_tag) + len(seed_tag)
        expected_seed = 0 if world is template else -1623774494
        assert struct.unpack_from("<q", raw, start)[0] == expected_seed
        assert b"\x01\x08\x00gametest\x01" in raw
        assert world["world_icon.jpeg"] == Path("assets/world_icon.jpeg").read_bytes()
    for file in files:
        with file.open("rb") as stream:
            print(f"{hashlib.file_digest(stream, 'sha256').hexdigest()}  {file.name}")


if __name__ == "__main__":
    verify(Path("build/releases"))
