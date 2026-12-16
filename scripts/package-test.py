"""Produce paired retail Bedrock test installers from an upstream TypeScript build."""
from pathlib import Path
from book import prepare_book
from world_version import BASE_GAME_VERSION as base, BASE_GAME_TEXT
from rocks import add_rocks
from archive_assets import add_archive
from atmosphere import add_atmosphere
import hashlib
import json, os, posixpath, re, struct, zipfile, uuid

root = Path(__file__).resolve().parents[1]
out = root / "build"
revision = int(os.getenv("GITHUB_RUN_NUMBER", "0"))
version = [5, 16, revision]
assert 0 <= revision < 65536

namespace = uuid.UUID("1d34b687-dbb1-4273-8e75-28217bf7c7e4")


def encode(obj):
    return json.dumps(obj, indent=2).encode()


def installer(filename, files):
    with zipfile.ZipFile(out / filename, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in sorted(files.items()):
            z.writestr(name, data)
    with zipfile.ZipFile(out / filename) as z:
        assert z.testzip() is None
        assert not any(p.startswith("db/") or p.endswith((".ts", ".md")) for p in z.namelist())
        assert all(z.read(p) == b for p, b in files.items())
    print(filename, len(files), "entries")


def pack(kind, legacy):
    folder = root / "packs" / kind
    files = {}
    for p in folder.rglob("*"):
        rel = p.relative_to(folder).as_posix()
        if not p.is_file() or rel.startswith("scripts/") or p.name == ".DS_Store":
            continue
        if legacy and kind == "BP" and rel.startswith("biomes/"):
            continue
        data = p.read_bytes()
        # Podzol was indistinguishable from dirt. Let the native forest
        # floor show through only while the two textures are identical.
        if (kind == "RP" and rel in {"textures/blocks/dirt_podzol_side.png",
                                     "textures/blocks/dirt_podzol_top.png"}
                and data == (p.parent / "dirt.png").read_bytes()):
            continue
        # Upstream uses the same transparent PNG to hide plants and solid
        # blocks. Opaque village walls render black. Also reveal invisible bamboo stalks.
        if (kind == "RP" and rel.startswith("textures/blocks/")
                and p.stem.startswith(("hardened_clay", "glazed_terracotta_", "stonebrick",
                                      "red_sand", "suspicious_sand_", "suspicious_gravel_",
                                      "amethyst_block", "budding_amethyst", "prismarine_",
                                      "sea_lantern", "bone_block_", "ice_packed", "blue_ice",
                                      "packed_mud", "moss_block", "raw_copper_block",
                                      "bamboo_stem", "bamboo_leaf", "bamboo_singleleaf",
                                      "bamboo_small_leaf", "bamboo_sapling"))
                and hashlib.sha256(data).hexdigest() ==
                "0894a75c00952d88e5292fbf0e5ae7fd71d00c5533b5f51f1fe69c20e564c6a2"):
            continue
        files[rel] = data
    if kind == "BP":
        prepare_book(files)
    else:
        # Use the retail Classic inventory and crafting layouts.
        files.pop("ui/inventory_screen.json", None)
    add_rocks(files, kind)
    add_archive(files, kind)
    manifest = json.loads(files["manifest.json"])
    if kind == "RP":
        add_atmosphere(files, manifest)
    for entry in [manifest["header"], *manifest["modules"]]:
        entry["version"] = version
        if legacy:
            entry["uuid"] = str(uuid.uuid5(namespace, entry["uuid"]))
    if legacy:
        manifest["header"]["name"] += " Legacy"
    if kind == "BP":
        # Only ship outputs corresponding to current TypeScript inputs.
        for src in (folder / "scripts").rglob("*.ts"):
            if src.name.endswith(".d.ts"):
                continue
            js = src.relative_to(folder / "scripts").with_suffix(".js")
            files["scripts/" + js.as_posix()] = (out / "js" / js).read_bytes()
        for path, data in files.items():
            if path.endswith(".js"):
                for dep in re.findall(rb"""["'](\.[^"']+\.js)["']""", data):
                    assert posixpath.normpath(posixpath.join(posixpath.dirname(path), dep.decode())) in files, dep
        assert manifest["modules"][1]["entry"] in files
        if legacy:
            slime = json.loads(files["entities/slime.json"])
            del slime["minecraft:entity"]["components"]["minecraft:mob_effect_immunity"]
            files["entities/slime.json"] = encode(slime)
    return manifest, files


def metadata():
    # Only modify the known blank BDS control, never an existing user save.
    raw = (root / "research/probes/level.dat").read_bytes()
    b = raw[8:]
    assert len(b) == struct.unpack("<I", raw[4:8])[0] and b.endswith(b"\0")
    key = b"\x0a\x0b\x00experiments"
    assert b.count(key) == 1 and b"gametest" not in b and b"baseGameVersion" not in b
    b = b.replace(key, key + b"\x01\x08\x00gametest\x01")
    for flag in (b"experiments_ever_used", b"saved_with_toggled_experiments"):
        assert b.count(flag + b"\0") == 1
        b = b.replace(flag + b"\0", flag + b"\1")
    value = BASE_GAME_TEXT.encode()
    b = b[:-1] + b"\x08\x0f\x00baseGameVersion" + struct.pack("<H", len(value)) + value + b"\0"
    # Enable cheats and coordinates in fresh world metadata.
    for setting in ("commandsEnabled", "showcoordinates"):
        tag = b"\x01" + struct.pack("<H", len(setting)) + setting.encode()
        if tag in b:
            assert b.count(tag) == 1
            offset = b.index(tag) + len(tag)
            b = b[:offset] + b"\x01" + b[offset+1:]
        else:
            assert b.endswith(b"\0")
            b = b[:-1] + tag + b"\x01\0"
    return raw[:4] + struct.pack("<I", len(b)) + b


for legacy in [False, True]:
    content = {}
    rp, resources = pack("RP", legacy)
    bp, behavior = pack("BP", legacy)
    link = next(d for d in bp["dependencies"] if "uuid" in d)
    link.update(uuid=rp["header"]["uuid"], version=version)
    if legacy:
        header = dict(name="pack.name", description="pack.description", version=version,
                      uuid=str(namespace), base_game_version=base, allow_random_seed=True,
                      lock_template_options=False)
        module = dict(type="world_template", version=version, uuid=str(uuid.uuid5(namespace, "module")))
        content = {"manifest.json": encode(dict(format_version=2, header=header, modules=[module])),
                   "level.dat": metadata(), "levelname.txt": b"Golden Age Legacy",
                   "world_icon.jpeg": (root / "assets/world_icon.jpeg").read_bytes(),
                   "texts/languages.json": encode(["en_US"]),
                   "texts/en_US.lang": b"pack.name=Golden Age Legacy\npack.description=Classic terrain test with Beta APIs\n"}
    for kind, label, manifest, files in [("BP","behavior",bp,behavior), ("RP","resource",rp,resources)]:
        files["manifest.json"] = encode(manifest)
        prefix = kind
        if legacy:
            prefix = label + "_packs/" + kind
            content["world_" + label + "_packs.json"] = encode([dict(pack_id=manifest["header"]["uuid"], version=version)])
        content.update({prefix + "/" + p: data for p, data in files.items()})
    installer("Golden-Age-Legacy.mctemplate" if legacy else "Golden-Age.mcaddon", content)
