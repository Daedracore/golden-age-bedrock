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
    with TemporaryDirectory(prefix="goldenrock-portable-nether-") as scratch:
        server = build.get_bds(Path(scratch))
        name = "PortableNetherPreview"
        save = server / "worlds" / name
        save.mkdir(parents=True)
        unpack_preview(preview, save)
        (save / "level.dat").write_bytes(build.metadata(1024, name))
        bp = save / "behavior_packs/BP"
        walk_probe_assets(bp, "phased", stream_windows=False)
        with (bp / "scripts/world/terrain/runtime.js").open("a") as runtime:
            fringe = os.environ.get("GOLDENROCK_PORTAL_FRINGE_FIXTURE") == "1"
            runtime.write("\nconst portalFringeFixture = " + json.dumps(fringe) + ";\n")
            expectation = os.environ.get("GOLDENROCK_STREAM_FAIRNESS_FIXTURE", "")
            runtime.write("\nconst streamFairnessExpectation = " + json.dumps(expectation) + ";\n")
            runtime.write((HERE / "beta-nether-preview-round-trip.js").read_text())
        if fringe:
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
            def instrument(code, anchor, insert):
                assert code.count(anchor) == 1, anchor
                return code.replace(anchor, insert + anchor)

            audited_leases = source.replace(needle, audit + needle)
            audited_leases = instrument(
                audited_leases, "    const manager = world.tickingAreaManager;",
                '    if (d.id === "goldenrock:beta_nether" && center.x < -20) console.warn("[Goldenrock terrain] FRINGE TRACE lease request " + radius + " tick=" + system.currentTick);\n',
            )
            audited_leases = instrument(
                audited_leases, "        return await use();",
                '        if (d.id === "goldenrock:beta_nether" && center.x < -20) console.warn("[Goldenrock terrain] FRINGE TRACE lease writable " + radius + " tick=" + system.currentTick);\n',
            )
            leases.write_text(audited_leases)
            transfer = bp / "scripts/world/beta-nether/portal-transfer.js"
            trace = transfer.read_text()
            trace = instrument(
                trace, "        const trip = tail.then(async () => {",
                '        if (source.origin.x < -4000) console.warn("[Goldenrock terrain] FRINGE TRACE transfer queued tick=" + system.currentTick);\n',
            )
            trace = instrument(
                trace, "    for (const site of portalSites(hint, SITE_RADIUS)) {",
                '    let fixtureChecks = 0;\n'
                '    const traceFixture = hint.x < -400 && hint.x > -600;\n'
                '    if (traceFixture) console.warn("[Goldenrock terrain] FRINGE TRACE search started tick=" + system.currentTick);\n',
            )
            loop = "    for (const site of portalSites(hint, SITE_RADIUS)) {"
            trace = trace.replace(loop, loop + '\n'
                '        if (traceFixture && ++fixtureChecks % 50000 === 0) console.warn("[Goldenrock terrain] FRINGE TRACE scanned " + fixtureChecks + " tick=" + system.currentTick);')
            transfer.write_text(trace)
        (server / "server.properties").write_text(
            f"level-name={name}\nlevel-seed=1024\nallow-cheats=true\nonline-mode=false\n"
            "server-port=19440\nserver-portv6=19441\ncontent-log-file-enabled=true\n"
            "difficulty=normal\ntick-distance=4\n"
        )
        build.bds(server, [
            ("execute in overworld positioned 0 150 0 run gametest run grwalk:nether_template",
             "NETHER TEMPLATE PASS"),
        ], match=True)


if __name__ == "__main__":
    main()
