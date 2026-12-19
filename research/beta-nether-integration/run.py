"""Run the integrated portal proof in a disposable copy of the packs."""
import importlib.util
import json
import shutil
import subprocess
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
    with TemporaryDirectory(prefix="goldenrock-nether-integration-") as working:
        server = build.get_bds(Path(working))
        name = "GoldenrockNetherIntegration"
        save = server / "worlds" / name
        save.mkdir(parents=True)
        (save / "level.dat").write_bytes(build.metadata(1024, name))
        build.pack_refs(ROOT / "build/packs", save)
        bp = save / "behavior_packs/BP"
        rp = save / "resource_packs/RP"
        for key, pack in (("BP", bp), ("RP", rp)):
            source = HERE / "atmosphere" / key
            for asset in sorted(source.glob("*/*.json")):
                dest = pack / asset.relative_to(source)
                if dest.exists():
                    raise ValueError(f"Atmosphere proof may not replace a bundled asset: {dest.name}")
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(asset, dest)
        rules_key = "minecraft:spawn_rules"
        for asset in sorted((HERE / "ecology/rules").glob("*.json")):
            dest = bp / "spawn_rules" / asset.name
            inherited = json.loads(dest.read_text())
            candidate = json.loads(asset.read_text())
            extra = candidate[rules_key]["conditions"].pop()
            if inherited != candidate:
                raise ValueError(f"Refusing to change inherited native spawn rules: {asset.name}")
            biome_filter = extra["minecraft:biome_filter"]
            if biome_filter != {"test": "has_biome_tag", "operator": "==", "value": "goldenrock_beta_nether"}:
                raise ValueError(f"Unscoped test spawn rule: {asset.name}")
            shutil.copyfile(asset, dest)
        walk_probe_assets(bp, "phased", stream_windows=False)
        dimension = json.loads((bp / "dimensions/beta_live.json").read_text())
        dimension["minecraft:dimension"]["description"]["identifier"] = "goldenrock:probe_nether"
        components = dimension["minecraft:dimension"]["components"]
        components["minecraft:default_biome"] = {"biome": "goldenrock:beta_nether_climate"}
        # Per the custom dimension schema, omitting clouds is how we disable them.
        components.pop("minecraft:clouds", None)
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
        terrain = bp / "scripts/world/terrain"
        subprocess.run(["node", HERE / "prepare-modules.mjs", terrain], cwd=ROOT, check=True)
        with (terrain / "runtime.js").open("a") as runtime:
            runtime.write("\n" + (HERE / "probe.js").read_text())
            runtime.write("\n" + (HERE / "ecology/natural.js").read_text())
        (server / "server.properties").write_text(
            f"level-name={name}\nlevel-seed=1024\nallow-cheats=true\nonline-mode=false\n"
            "server-port=19420\nserver-portv6=19421\ncontent-log-file-enabled=true\n"
            "difficulty=normal\ntick-distance=4\n"
        )
        build.bds(server, [("execute in overworld positioned 0 150 0 run gametest run grwalk:nether_natural",
                           "NETHER NATURAL ECOLOGY PASS")], match=True)


if __name__ == "__main__":
    main()
