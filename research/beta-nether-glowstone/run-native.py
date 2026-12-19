"""Prove candidate Nether source modules in a temporary Bedrock pack."""
import importlib.util
import json
from pathlib import Path
from sys import path
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
path.insert(0, str(ROOT / "scripts"))

spec = importlib.util.spec_from_file_location("build_beta_world", ROOT / "scripts/build-beta-world.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


def main():
    with TemporaryDirectory(prefix="goldenrock-candidate-nether-") as working:
        server = build.get_bds(Path(working))
        name = "GoldenrockCandidateNether"
        save = server / "worlds" / name
        save.mkdir(parents=True)
        (save / "level.dat").write_bytes(build.metadata(1024, name))
        build.pack_refs(ROOT / "build/packs", save)
        bp = save / "behavior_packs/BP"
        dimension = json.loads((bp / "dimensions/beta_live.json").read_text())
        dimension["minecraft:dimension"]["description"]["identifier"] = "goldenrock:nether_writer_probe"
        (bp / "dimensions/nether_writer_probe.json").write_text(json.dumps(dimension))
        compiled = ROOT / "build/glow-research/research/beta-nether-glowstone"
        runtime_directory = bp / "scripts/world/terrain"
        for filename in ("glowstone.js", "owned-glowstone.js"):
            script = (compiled / filename).read_text().replace("../../packs/BP/scripts/world/", "../")
            (runtime_directory / filename).write_text(script)
        (runtime_directory / "native-owner.js").write_text((HERE / "native-owner.js").read_text())
        with (bp / "scripts/world/terrain/runtime.js").open("a") as runtime:
            runtime.write("\n" + (HERE / "native-probe.js").read_text())
        (server / "server.properties").write_text(
            f"level-name={name}\nlevel-seed=1024\nallow-cheats=true\nonline-mode=false\n"
            "server-port=19420\nserver-portv6=19421\ncontent-log-file-enabled=true\n"
        )
        build.bds(server, [("scriptevent grprobe:nether_candidate_write", "NATIVE GLOWSTONE PASS")],
                  match=True)


if __name__ == "__main__":
    main()
