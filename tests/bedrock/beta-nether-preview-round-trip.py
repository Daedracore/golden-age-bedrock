"""Run the Nether round trip using packs unpacked from the candidate .mctemplate."""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
import os
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from terrain_walk_check import walk_probe_assets

spec = spec_from_file_location("goldenrock_build", ROOT / "scripts/build-beta-world.py")
build = module_from_spec(spec)
spec.loader.exec_module(build)


def unpack_preview(archive, save):
    with ZipFile(archive) as template:
        assert template.testzip() is None
        manifest = json.loads(template.read("manifest.json"))
        assert "Nether Preview" in manifest["header"]["name"]
        assert manifest["header"]["allow_random_seed"]
        for name in template.namelist():
            assert not name.startswith("db/")
            assert "nether_template" not in name and "grwalk/" not in name
            if name.startswith(("behavior_packs/", "resource_packs/")) or name in (
                "world_behavior_packs.json", "world_resource_packs.json",
            ):
                template.extract(name, save)
        for kind, directory in (("behavior", "BP"), ("resource", "RP")):
            pack_id = json.loads(template.read(f"{kind}_packs/{directory}/manifest.json"))["header"]["uuid"]
            assert json.loads(template.read(f"world_{kind}_packs.json"))[0]["pack_id"] == pack_id


def main():
    preview, = (ROOT / "build/releases").glob("*-Nether-Preview.mctemplate")
    seed = int(os.environ.get("GOLDENROCK_NETHER_CENSUS_SEED", "1024"))
    assert -(1 << 63) <= seed < (1 << 63)
    with TemporaryDirectory(prefix="goldenrock-portable-nether-") as scratch:
        server = build.get_bds(Path(scratch))
        name = "PortableNetherPreview"
        save = server / "worlds" / name
        save.mkdir(parents=True)
        unpack_preview(preview, save)
        (save / "level.dat").write_bytes(build.metadata(seed, name))
        bp = save / "behavior_packs/BP"
        walk_probe_assets(bp, "phased", stream_windows=False)
        voxel_proof = os.environ.get("GOLDENROCK_NETHER_SPARSE_VOXEL_PROOF") == "1"
        if voxel_proof:
            region_dir = bp / "scripts/world/beta-nether"
            streamer = region_dir / "nether-region.js"
            compiled = streamer.read_text()
            anchor = "function startBackgroundStreaming() {"
            assert compiled.count(anchor) == 1
            streamer.write_text(compiled.replace(anchor, anchor + " return;"))
            (region_dir / "nether-sparse-native-test.js").write_text((HERE / "beta-nether-sparse-native-writer.js").read_text())
        with (bp / "scripts/world/terrain/runtime.js").open("a") as runtime:
            expectation = os.environ.get("GOLDENROCK_STREAM_FAIRNESS_FIXTURE", "")
            runtime.write("\nconst streamFairnessExpectation = " + json.dumps(expectation) + ";\n")
            runtime.write("\nconst censusSeed = " + json.dumps(str(seed)) + ";\n")
            population = os.environ.get("GOLDENROCK_LIVE_POPULATION_PROOF", "")
            runtime.write("\nconst livePopulationMode = " + json.dumps(population) + ";\n")
            timing = os.environ.get("GOLDENROCK_NETHER_TIMING_PROOF") == "1"
            runtime.write("\nconst netherTimingProof = " + json.dumps(timing) + ";\n")
            writer_mode = os.environ.get("GOLDENROCK_NETHER_SPARSE_MODE", "boxes")
            assert writer_mode in {"boxes", "sparse"}
            runtime.write("\nconst netherTimingVariant = " + json.dumps(writer_mode) + ";\n")
            frontier = os.environ.get("GOLDENROCK_NETHER_MOVING_PROOF") == "1"
            runtime.write("\nconst widerHorizonProof = " + json.dumps(not frontier) + ";\n")
            runtime.write("\nconst movingFrontierProof = " + json.dumps(frontier) + ";\n")
            runtime.write("\nconst sparseVoxelProof = " + json.dumps(voxel_proof) + ";\n")
            if voxel_proof:
                runtime.write('import { SparseRigidWriter as VoxelProbeWriter } from "../beta-nether/nether-sparse-native-test.js";\n')
            runtime.write((HERE / "beta-nether-preview-round-trip.js").read_text())
        interrupted = os.environ.get("GOLDENROCK_PORTAL_INTERRUPTION_PROOF") == "1"
        with (bp / "scripts/world/terrain/runtime.js").open("a") as runtime:
            runtime.write("\nconst interruptedPortalProof = " + json.dumps(interrupted) + ";\n")
        if interrupted:
            integration = bp / "scripts/world/beta-nether/portal-transfer.js"
            production = integration.read_text()
            original = "await system.waitTicks(4);"
            assert production.count(original) == 1
            integration.write_text(production.replace(
                original, "globalThis.goldenrockPortalFadeEvidence?.(player, frame);\n        " + original
            ))
        priority = os.environ.get("GOLDENROCK_NETHER_FRONTIER_PRIORITY", "adaptive")
        assert priority in {"control", "adaptive"}
        if priority == "control":
            streamer = bp / "scripts/world/beta-nether/nether-region.js"
            compiled = streamer.read_text()
            line = "const priority = streamPriority(x, z, heading, movement);"
            assert compiled.count(line) == 1
            streamer.write_text(compiled.replace(line,
                "const priority = 4 * (x * x + z * z) - (x * heading.x + z * heading.z);"))
        if timing:
            streamer = bp / "scripts/world/beta-nether/nether-region.js"
            compiled = streamer.read_text()
            for anchor, evidence in (
                ("        plans.push(", '        globalThis.goldenrockNetherStreamTrace?.("rawReady", chunk);\n'),
                ("            const writer = new NetherChunkPhaseWriter", '            globalThis.goldenrockNetherStreamTrace?.(phase, chunk);\n'),
                ("                markBuilt(chunk);", '                globalThis.goldenrockNetherStreamTrace?.("commit", chunk);\n'),
                ("            lastServed = player.id;", '            globalThis.goldenrockNetherStreamTrace?.("selected", next);\n'),
            ):
                assert compiled.count(anchor) == 1, anchor
                compiled = compiled.replace(anchor, evidence + anchor)
            payload = "() => generateRegion(d, worldGenerator(), [next], enqueuePopulation, LIVE_STREAM_WRITE_SLICE)"
            assert compiled.count(payload) == 1
            compiled = compiled.replace(payload, '() => { globalThis.goldenrockNetherStreamTrace?.("leaseReady", next);'
                                        ' return generateRegion(d, worldGenerator(), [next], enqueuePopulation, LIVE_STREAM_WRITE_SLICE); }')
            advance = "const progress = writer.advance(writeSlice);"
            assert compiled.count(advance) == 1
            compiled = compiled.replace(
                advance, "const sampled = globalThis.goldenrockNetherBurstTrace;"
                " const burstStart = sampled ? Date.now() : 0;"
                " const progress = writer.advance(writeSlice);"
                " sampled?.(phase, chunk, Date.now() - burstStart, progress.written);"
            )
            if writer_mode == "sparse":
                helper = streamer.with_name("nether-sparse-native-test.js")
                helper.write_text((HERE / "beta-nether-sparse-native-writer.js").read_text())
                constructor = "new NetherChunkPhaseWriter(write, phase, sink)"
                assert compiled.count(constructor) == 1
                compiled = 'import { SparseRigidWriter } from "./nether-sparse-native-test.js";\n' + compiled.replace(
                    constructor, '(phase === "rigid" && writeSlice ? new SparseRigidWriter(d, write) : ' + constructor + ')'
                )
            streamer.write_text(compiled)
        if population == "enabled":
            writer = bp / "scripts/world/beta-nether/nether-population-bridge.js"
            compiled = writer.read_text()
            line = '        target.setType(p.kind === "spring" ? "minecraft:flowing_lava" : "minecraft:" + p.kind);'
            assert compiled.count(line) == 1
            writer.write_text(compiled.replace(line, line + "\n        globalThis.goldenrockNativePopulationEvidence?.push(p);"))
        (server / "server.properties").write_text(
            f"level-name={name}\nlevel-seed={seed}\nallow-cheats=true\nonline-mode=false\n"
            "server-port=19440\nserver-portv6=19441\ncontent-log-file-enabled=true\n"
            "difficulty=normal\ntick-distance=4\n"
        )
        build.bds(server, [
            ("execute in overworld positioned 0 150 0 run gametest run grwalk:nether_template",
             "NETHER TEMPLATE PASS"),
        ], match=True)


if __name__ == "__main__":
    main()
