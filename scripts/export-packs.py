"""Export both linked packs directly from a world template for manual reimport."""
import io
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
