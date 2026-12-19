"""Build a disposable BDS world around the portal proof. Never package it."""
import importlib.util
import json
import shutil
import os
import subprocess
from queue import Queue
from threading import Thread
from time import monotonic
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


def run_oracle(server):
    child = subprocess.Popen(["./bedrock_server"], cwd=server, env=os.environ | {"LD_LIBRARY_PATH": "."},
                             stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                             text=True, bufsize=1)
    output = Queue()

    def consume():
        for text in child.stdout:
            print(text, end="", flush=True)
            output.put(text)
        output.put(None)

    def expect(flag, seconds):
        end = monotonic() + seconds
        while monotonic() < end:
            line = output.get(timeout=max(0.1, end - monotonic()))
            if line is None or "NATIVE PORTAL ORACLE ERROR" in line or "ERROR] [Scripting]" in line:
                raise RuntimeError(line or "Server exited")
            if flag in line:
                return
        raise TimeoutError(flag)

    Thread(target=consume, daemon=True).start()
    try:
        expect("Server started", 35)
        child.stdin.write("execute in overworld positioned 0 150 0 run gametest run grwalk:native_portal_oracle\n")
        child.stdin.flush()
        expect("NATIVE PORTAL ORACLE PASS", 200)
    finally:
        if child.poll() is None:
            child.stdin.write("stop\n")
            child.stdin.flush()
            child.wait(timeout=35)


def main():
    with TemporaryDirectory(prefix="goldenrock-portal-proof-") as working:
        server = build.get_bds(Path(working))
        name = "GoldenrockPortalProof"
        save = server / "worlds" / name
        save.mkdir(parents=True)
        (save / "level.dat").write_bytes(build.metadata(1024, name))
        bp = save / "behavior_packs/BP"
        template = bp / "scripts/world/terrain/runtime.js"
        template.parent.mkdir(parents=True)
        template.touch()
        version = [1, 0, 0]
        header_id = "f701ad4a-1210-4149-b3bf-8b1f1f697f7b"
        template_manifest = {
            "format_version": 2,
            "header": {"name": "Native portal oracle", "description": "Disposable test only",
                       "uuid": header_id, "version": version, "min_engine_version": [1, 26, 70]},
            "modules": [{"type": "script", "language": "javascript", "entry": "scripts/oracle.js",
                         "uuid": "5c26236f-8ff1-440b-a8ea-de4435d5611d", "version": version}],
            "dependencies": [{"module_name": "@minecraft/server", "version": "2.13.0-beta"}],
        }
        (bp / "manifest.json").write_text(json.dumps(template_manifest))
        (save / "world_behavior_packs.json").write_text(json.dumps([{"pack_id": header_id, "version": version}]))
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
        run_oracle(server)


if __name__ == "__main__":
    main()
