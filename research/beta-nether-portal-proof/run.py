"""Build a disposable BDS world around the portal proof. Never package it."""
import importlib.util
import json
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
        dimension = json.loads((bp / "dimensions/beta_live.json").read_text())
        dimension["minecraft:dimension"]["description"]["identifier"] = "goldenrock:probe_nether"
        (bp / "dimensions/probe_nether.json").write_text(json.dumps(dimension))
        (bp / "blocks").mkdir(exist_ok=True)
        block = {
            "format_version": "1.26.0",
            "minecraft:block": {
                "description": {"identifier": "goldenrock:probe_portal"},
                "components": {
                    "minecraft:collision_box": False,
                    "minecraft:geometry": "minecraft:geometry.full_block",
                    "minecraft:material_instances": {
                        "*": {"texture": "glass", "render_method": "blend"}
                    },
                    "minecraft:light_emission": 10,
                }
            },
        }
        (bp / "blocks/probe_portal.json").write_text(json.dumps(block))
        with (bp / "scripts/world/terrain/runtime.js").open("a") as runtime:
            runtime.write("\n" + (HERE / "probe.js").read_text())
            runtime.write("\n" + (HERE / "mechanics.js").read_text())
        (server / "server.properties").write_text(
            f"level-name={name}\nlevel-seed=1024\nallow-cheats=true\nonline-mode=false\n"
            "server-port=19420\nserver-portv6=19421\ncontent-log-file-enabled=true\n"
        )
        build.bds(server, [("execute in overworld positioned 0 150 0 run gametest run grwalk:nether_mechanics",
                           "NETHER MECHANICS PROOF PASS")], match=True)


if __name__ == "__main__":
    main()
