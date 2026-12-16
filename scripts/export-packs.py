"""Export both linked packs directly from a world template for manual reimport."""
import io
import os
import json
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

source = Path(sys.argv[1])
target = source.with_suffix(".mcaddon")
with ZipFile(source) as world, ZipFile(target, "w") as addon:
    for label, kind in (("resource", "RP"), ("behavior", "BP")):
        prefix = f"{label}_packs/{kind}/"
        buffer = io.BytesIO()
        with ZipFile(buffer, "w", ZIP_DEFLATED) as pack:
            for path in world.namelist():
                if path.startswith(prefix):
                    pack.writestr(path[len(prefix):], world.read(path))
        with ZipFile(buffer) as pack:
            assert pack.testzip() is None
            manifest = json.loads(pack.read("manifest.json"))
            header = manifest["header"]
            assert json.loads(world.read(f"world_{label}_packs.json")) == [
                dict(pack_id=header["uuid"], version=header["version"])]
            if kind == "RP":
                dependency = dict(uuid=header["uuid"], version=header["version"])
                assert len(manifest["subpacks"]) == 4
            else:
                assert dependency in manifest["dependencies"]
                assert "scripts/main.js" in pack.namelist()
        addon.writestr(f"{source.stem}-{kind}.mcpack", buffer.getvalue())
print(target)

# Put the globally installed packs first, then the exact matching template.
bundle = source.with_name(source.stem.replace("-Worlds-", "-Complete-") + ".mcaddon")
assert bundle != target
with ZipFile(target) as packs, ZipFile(bundle, "w") as complete:
    for entry in packs.namelist():
        complete.writestr(entry, packs.read(entry))
    complete.write(source, source.name)

with ZipFile(bundle) as complete, ZipFile(target) as packs:
    expected = [f"{source.stem}-{kind}.mcpack" for kind in ("RP", "BP")]
    assert complete.namelist() == expected + [source.name]
    assert complete.testzip() is None
    assert complete.read(source.name) == source.read_bytes()
    for entry in expected:
        assert complete.read(entry) == packs.read(entry)
print(bundle)

if os.getenv("GITHUB_OUTPUT"):
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print(f"installer={bundle}", file=output)
