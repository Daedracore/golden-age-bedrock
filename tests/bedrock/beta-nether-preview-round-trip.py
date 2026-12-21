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
        portal_fringe = os.environ.get("GOLDENROCK_PORTAL_FRINGE_FIXTURE") == "1"
        if voxel_proof:
            region_dir = bp / "scripts/world/beta-nether"
            streamer = region_dir / "nether-region.js"
            compiled = streamer.read_text()
            anchor = "function startBackgroundStreaming() {"
            assert compiled.count(anchor) == 1
            streamer.write_text(compiled.replace(anchor, anchor + " return;"))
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
            first_view = os.environ.get("GOLDENROCK_NETHER_FIRST_VIEW_PROOF") == "1"
            runtime.write("\nconst firstViewProof = " + json.dumps(first_view) + ";\n")
            runtime.write("\nconst portalFringeFixture = " + json.dumps(portal_fringe) + ";\n")
            runtime.write((HERE / "beta-nether-preview-round-trip.js").read_text())
        footprint = os.environ.get("GOLDENROCK_NETHER_VIEW_FOOTPRINT", "control")
        assert footprint in {"control", "exit_ring", "exit_lit"}
        if footprint != "control":
            region = bp / "scripts/world/beta-nether/nether-region.js"
            compiled = region.read_text()
            service = "    return { withRegion, startBackgroundStreaming };"
            assert compiled.count(service) == 1
            hook = """    globalThis.goldenrockWarmArrivalRing = async (d, stand) => {
        delete globalThis.goldenrockWarmArrivalRing;
        const center = chunkAt(stand);
        if (chunkRing(center, 1).every(built)) return;
        await withWritableRegion(d, center, 1, () =>
            generateRegion(d, worldGenerator(), chunkRing(center, 1), enqueuePopulation, LIVE_STREAM_WRITE_SLICE));
    };
"""
            if footprint == "exit_lit":
                hook = """    globalThis.goldenrockWarmArrivalRing = async (d, stand, stillWaiting) => {
        delete globalThis.goldenrockWarmArrivalRing;
        const center = chunkAt(stand);
        const ring = chunkRing(center, 1);
        const start = system.currentTick;
        await withWritableRegion(d, center, 1, async () => {
            await generateRegion(d, worldGenerator(), ring, enqueuePopulation, LIVE_STREAM_WRITE_SLICE);
            if (!population || !stillWaiting()) return;
            const planAt = system.currentTick;
            const priority = (chunk) => Math.hypot(chunk.x * 16 + 8 - stand.x, chunk.z * 16 + 8 - stand.z);
            const owners = [...ring].sort((a, b) => priority(a) - priority(b)).slice(0, 3);
            let completed = 0;
            const distance = (p, pos) => Math.max(Math.abs(p.x + 0.5 - pos.x), Math.abs(p.z + 0.5 - pos.z));
            for (const chunk of owners) {
                if (!stillWaiting() || system.currentTick - planAt >= 30) break;
                const key = populationKey(chunk);
                const task = pendingPopulation.get(key);
                if (!task) continue;
                const plan = await population.plan(chunk);
                if (!stillWaiting() || pendingPopulation.get(key) !== task) continue;
                const avoid = (p, pos) => p.kind === "spring" ? distance(p, pos) <= 4 && p.y >= pos.y - 2 :
                    distance(p, pos) <= 2 && Math.abs(p.y - pos.y) <= 3;
                await applyNetherPopulation(d, plan, (p) => task.edits.has(editKey(p)) || avoid(p, stand) ||
                    world.getAllPlayers().some((visitor) => visitor.dimension.id === BETA_NETHER && avoid(p, visitor.location)));
                if (pendingPopulation.get(key) === task) pendingPopulation.delete(key);
                completed++;
            }
            console.warn("NETHER ARRIVAL POPULATION PROBE " + JSON.stringify({
                roofTicks: planAt - start, decorationTicks: system.currentTick - planAt, completed
            }));
        });
    };
"""
            region.write_text(compiled.replace(service, hook + service))
            portal = bp / "scripts/world/beta-nether/portal-transfer.js"
            compiled = portal.read_text()
            teleport = "    if (!stand ||"
            assert compiled.count(teleport) == 1
            # Warm before fade without changing the production frame choice or cancellation check.
            fade = "    try {\n        player.camera.fade("
            assert compiled.count(fade) == 1
            warm = """    if (d.id === BETA_NETHER && globalThis.goldenrockWarmArrivalRing) {
        const preflight = safeStandingPoint(frame, (p) => blockAt(d, p)?.typeId);
        if (preflight) await globalThis.goldenrockWarmArrivalRing(d, preflight, inOrigin);
        if (!inOrigin()) return;
    }
"""
            portal.write_text(compiled.replace(fade, warm + fade))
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
        portal_batch = os.environ.get("GOLDENROCK_NETHER_PORTAL_BATCH")
        if portal_batch:
            assert portal_batch in {"boxes", "sparse"}
            streamer = bp / "scripts/world/beta-nether/nether-region.js"
            compiled = streamer.read_text()
            enable = "createBedrockNetherSink(d, writeSlice !== undefined)"
            assert compiled.count(enable) == 1
            if portal_batch == "sparse":
                streamer.write_text(compiled.replace(enable, "createBedrockNetherSink(d, true)"))
        if portal_fringe:
            leases = bp / "scripts/world/beta-nether/region-lease.js"
            source = leases.read_text()
            needle = "    const manager = world.tickingAreaManager;"
            assert source.count(needle) == 1
            audit = (
                '    if (radius === 2 && d.id === "goldenrock:beta_nether") {\n'
                '        const key = "goldenrock:test_portal_5x5_count";\n'
                '        world.setDynamicProperty(key, Number(world.getDynamicProperty(key) ?? 0) + 1);\n'
                '    }\n'
            )
            leases.write_text(source.replace(needle, audit + needle))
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
            if writer_mode == "boxes":
                enable = "createBedrockNetherSink(d, writeSlice !== undefined)"
                assert compiled.count(enable) == 1
                compiled = compiled.replace(enable, "createBedrockNetherSink(d)")
            streamer.write_text(compiled)
        phase_variant = os.environ.get("GOLDENROCK_NETHER_EMPTY_PHASES", "exact")
        assert phase_variant in {"baseline", "exact"}
        if os.environ.get("GOLDENROCK_NETHER_EMPTY_PHASES"):
            streamer = bp / "scripts/world/beta-nether/nether-region.js"
            compiled = streamer.read_text()
            boundary = "if (!writeSlice || write.phases[phase].length > 0)\n                await system.waitTicks(1);"
            assert compiled.count(boundary) == 1
            trace = 'if (writeSlice && write.phases[phase].length === 0) globalThis.goldenrockLiveBudgetTrace?.("emptyPhase:" + phase);\n            '
            tail = "await system.waitTicks(1);" if phase_variant == "baseline" else boundary
            streamer.write_text(compiled.replace(boundary, trace + tail))
        if os.environ.get("GOLDENROCK_NETHER_LIVE_TRACE") == "1":
            streamer = bp / "scripts/world/beta-nether/nether-region.js"
            compiled = streamer.read_text()
            for old, updated in (
                ("            populating = true;", "            populating = true;\n            globalThis.goldenrockLiveBudgetTrace?.(\"decorationPlan\");"),
                ("                    return applyNetherPopulation(d, plan,", "                    globalThis.goldenrockLiveBudgetTrace?.(\"decorationWritable\");\n                    return applyNetherPopulation(d, plan,"),
                ("            }).finally(() => { populating = false; });", "            }).finally(() => { globalThis.goldenrockLiveBudgetTrace?.(\"decorationDone\"); populating = false; });"),
                ("            lastServed = player.id;", "            lastServed = player.id;\n            globalThis.goldenrockLiveBudgetTrace?.(\"terrainSelected\");"),
                ("() => generateRegion(d, worldGenerator(), [next], enqueuePopulation, LIVE_STREAM_WRITE_SLICE)", "() => { globalThis.goldenrockLiveBudgetTrace?.(\"terrainWritable\"); return generateRegion(d, worldGenerator(), [next], enqueuePopulation, LIVE_STREAM_WRITE_SLICE); }"),
                ("                if (placed)\n                    retryAt.delete(populationKey(next));", "                globalThis.goldenrockLiveBudgetTrace?.(\"terrainResult\");\n                if (placed)\n                    retryAt.delete(populationKey(next));"),
                ("                console.warn(\"Goldenrock Nether stream: \" + String(error));", "                globalThis.goldenrockLiveBudgetTrace?.(\"terrainError\");\n                console.warn(\"Goldenrock Nether stream: \" + String(error));"),
            ):
                assert compiled.count(old) == 1, old
                compiled = compiled.replace(old, updated)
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
