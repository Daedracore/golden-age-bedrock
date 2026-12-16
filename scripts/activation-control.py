"""Minimal retail template for testing embedded pack activation without Golden Age."""
import json
import os
from pathlib import Path
import uuid
import struct
from zipfile import ZipFile, ZIP_DEFLATED

run = int(os.getenv("GITHUB_RUN_NUMBER", "0"))
attempt = int(os.getenv("GITHUB_RUN_ATTEMPT", "1"))
version = [1, run, attempt]
base = [1, 26, 70]
name = f"Pack Check {run}.{attempt}"
target = Path("build") / f"Pack-Check-{run}-{attempt}.mctemplate"


def manifest(kind):
    return dict(format_version=2,
                header=dict(name=f"{name} {kind}", description="Disposable pack activation test",
                            uuid=str(uuid.uuid4()), version=version, min_engine_version=base),
                modules=[dict(type=kind, uuid=str(uuid.uuid4()), version=version)])


def text(value):
    encoded = value.encode()
    return struct.pack("<H", len(encoded)) + encoded


def metadata():
    raw = Path("research/device/level.dat").read_bytes()
    data = raw[8:]
    assert len(data) == struct.unpack("<I", raw[4:8])[0]
    for key, old, new in [
        (b"\x08" + text("baseGameVersion"), text("1.17.0"), text(".".join(map(str, base)))),
        (b"\x04" + text("RandomSeed"), struct.pack("<q", 24680), bytes(8)),
        (b"\x01" + text("isRandomSeedAllowed"), b"\0", b"\1"),
    ]:
        assert data.count(key + old) == 1
        data = data.replace(key + old, key + new)
    key = b"\x08" + text("LevelName")
    start = data.index(key) + len(key)
    size = struct.unpack_from("<H", data, start)[0]
    data = data[:start] + text(name) + data[start + 2 + size:]
    return raw[:4] + struct.pack("<I", len(data)) + data


target.parent.mkdir(exist_ok=True)
with ZipFile(target, "w", ZIP_DEFLATED) as z:
    z.writestr("level.dat", metadata())
    root = manifest("world_template")
    root["header"].update(name="pack.name", description="pack.description", base_game_version=base,
                          lock_template_options=False, allow_random_seed=True)
    z.writestr("manifest.json", json.dumps(root))
    z.writestr("texts/languages.json", '["en_US"]')
    z.writestr("texts/en_US.lang", f"pack.name={name}\npack.description=Diagnostic only. Check chat for Behavior ON and Resources ON.\n")
    z.writestr("levelname.txt", name)
    z.write("assets/world_icon.jpeg", "world_icon.jpeg")
    for label, kind in [("behavior", "data"), ("resource", "resources")]:
        pack = manifest(kind)
        z.writestr(f"{label}_packs/check_{kind}/manifest.json", json.dumps(pack))
        z.writestr(f"world_{label}_packs.json", json.dumps([
            dict(pack_id=pack["header"]["uuid"], version=version)]))
    z.writestr("behavior_packs/check_data/functions/tick.json", '{"values":["check"]}')
    z.writestr("behavior_packs/check_data/functions/check.mcfunction",
               'tellraw @a[tag=!checked] {"rawtext":[{"text":"Behavior ON | "},{"translate":"ga.check.resources"}]}\n'
               'tag @a[tag=!checked] add checked\n')
    z.writestr("resource_packs/check_resources/texts/languages.json", '["en_US"]')
    z.writestr("resource_packs/check_resources/texts/en_US.lang",
               "ga.check.resources=Resources ON\ntile.dirt.default.name=Resource Check Dirt\ntile.dirt.name=Resource Check Dirt\n")
print(target)
