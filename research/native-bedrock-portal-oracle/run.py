"""Build a disposable BDS world around the portal proof. Never package it."""
import importlib.util
import json
import shutil
from pathlib import Path
from sys import path
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
path.insert(0, str(ROOT / "scripts"))
from terrain_walk_check import walk_probe_assets

spec = importlib.util.spec_from_file_location("build_beta_world", ROOT / "scripts/build-beta-world.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


def main():
    with TemporaryDirectory(prefix="goldenrock-portal-proof-") as working:
        server = build.get_bds(Path(working))
        name = "GoldenrockPortalProof"
        save = server / "worlds" / name
        save.mkdir(parents=True)
        (save / "level.dat").write_bytes(build.metadata(1024, name))
        build.pack_refs(ROOT / "build/packs", save)
        bp = save / "behavior_packs/BP"
        walk_probe_assets(bp, "phased", stream_windows=False)
        # Keep the fixture marker only. No authored blocks, rules, or pack runtime are loaded.
        mark = (bp / "structures/grwalk/marker.mcstructure").read_bytes()
        manifest = json.loads((bp / "manifest.json").read_text())
        manifest["modules"] = [m for m in manifest["modules"] if m["type"] == "script"]
        for module in manifest["modules"]:
            module["entry"] = "scripts/oracle.js"
        manifest["dependencies"] = [d for d in manifest["dependencies"]
                                    if d.get("module_name") in ("@minecraft/server", "@minecraft/server-gametest")]
        shutil.rmtree(bp)
        (bp / "structures/grwalk").mkdir(parents=True)
        (bp / "scripts").mkdir()
        (bp / "manifest.json").write_text(json.dumps(manifest))
        (bp / "structures/grwalk/marker.mcstructure").write_bytes(mark)
        (bp / "scripts/oracle.js").write_bytes((HERE / "oracle.js").read_bytes())
        (save / "world_resource_packs.json").write_text("[]")
        (server / "server.properties").write_text(
            f"level-name={name}\nlevel-seed=1024\nallow-cheats=true\nonline-mode=false\n"
            "server-port=19426\nserver-portv6=19427\ncontent-log-file-enabled=true\n"
        )
        build.bds(server, [("execute in overworld positioned 0 150 0 run gametest run grwalk:native_portal_oracle",
                           "NATIVE PORTAL ORACLE PASS")], match=True)


if __name__ == "__main__":
    main()
