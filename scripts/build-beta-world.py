"""Build a fresh Golden Age world with the compiled add-on and real seeded terrain."""
from pathlib import Path
from queue import Empty, Queue
from threading import Thread
from urllib.request import Request, urlopen
from zipfile import ZipFile, ZIP_DEFLATED
from world_version import enable_test_settings
from terrain_walk_check import walk_probe_assets
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
VERSION = "1.26.70.3"
LAYER = "ea4b9068858ec35ba5abc19d5c09b85cb69db498731fb63aeb96579afee4006d"
EXPERIMENTS = ("gametest", "upcoming_creator_features", "experimental_molang_features",
               "experimental_creator_cameras", "data_driven_biomes", "data_driven_items",
               "jigsaw_structures")


def seed_number(value):
    if re.fullmatch(r"[+-]?[0-9]+", value) and -(2**63) <= int(value) < 2**63:
        return int(value)
    units = value.encode("utf-16-le", errors="surrogatepass")
    result = 0
    for off in range(0, len(units), 2):
        result = (31 * result + int.from_bytes(units[off:off+2], "little")) & 0xffffffff
    return result - 2**32 if result >= 2**31 else result


def text(value):
    val = value.encode()
    return struct.pack("<H", len(val)) + val


def metadata(seed, name):
    raw = (ROOT / "research/device/level.dat").read_bytes()
    data = raw[8:]
    assert len(data) == struct.unpack_from("<I", raw, 4)[0]
    old = b"\x04" + text("RandomSeed") + struct.pack("<q", 24680)
    assert data.count(old) == 1
    data = data.replace(old, old[:-8] + struct.pack("<q", seed))
    for field, value in (("LevelName", name), ("baseGameVersion", "*")):
        key = b"\x08" + text(field)
        assert data.count(key) == 1, field
        off = data.index(key) + len(key)
        size = struct.unpack_from("<H", data, off)[0]
        data = data[:off] + text(value) + data[off+2+size:]
    key = b"\x0a" + text("experiments")
    assert data.count(key) == 1
    data = data.replace(key, key + b"".join(b"\x01" + text(f) + b"\x01" for f in EXPERIMENTS))
    for field in ("experiments_ever_used", "saved_with_toggled_experiments", "texturePacksRequired"):
        flag = b"\x01" + text(field)
        assert data.count(flag + b"\0") == 1
        data = data.replace(flag + b"\0", flag + b"\1")
    data = enable_test_settings(data)
    return raw[:4] + struct.pack("<I", len(data)) + data


def get_bds(work):
    user_dir = os.environ.get("GOLDENROCK_BDS_DIR")
    run_dir = work / "server"
    if user_dir:
        path = Path(user_dir).expanduser().resolve()
        if not (path / "bedrock_server").is_file():
            raise ValueError("GOLDENROCK_BDS_DIR must point to an unpacked Linux Bedrock Dedicated Server")
        shutil.copytree(path, run_dir, ignore=shutil.ignore_patterns("worlds", "ContentLog*", "packet-statistics.txt"))
        return run_dir
    # This pinned amd64 image layer carries the exact Bedrock server and stock assets.
    # Verify its content-address before unpacking; never ship the server with the world.
    scope = "https://auth.docker.io/token?service=registry.docker.io&scope=repository:mbentley/minecraft:pull"
    with urlopen(scope, timeout=25) as reply:
        token = json.load(reply)["token"]
    blob = f"https://registry-1.docker.io/v2/mbentley/minecraft/blobs/sha256:{LAYER}"
    tar = work / "bds-layer.tar.gz"
    with urlopen(Request(blob, headers={"Authorization": f"Bearer {token}"}), timeout=90) as reply, tar.open("wb") as out:
        shutil.copyfileobj(reply, out)
    with tar.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest()!=LAYER:
            raise RuntimeError("Bedrock server download checksum mismatch.")
    with tarfile.open(tar) as source:
        source.extractall(work, members=(m for m in source if m.name.startswith("opt/minecraft/")), filter="data")
    return work / "opt/minecraft"


def pack_refs(source, root):
    for label, kind in (("behavior", "BP"), ("resource", "RP")):
        dst = root / f"{label}_packs" / kind
        shutil.copytree(source / kind, dst)
        header = json.loads((dst / "manifest.json").read_bytes())["header"]
        (root / f"world_{label}_packs.json").write_text(json.dumps([dict(pack_id=header["uuid"],version=header["version"])]))


def bds(run, commands, match=None):
    process = subprocess.Popen(["./bedrock_server"], cwd=run, env=os.environ | {"LD_LIBRARY_PATH": "."},
                               stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               text=True, bufsize=1)
    output = Queue()

    def read():
        for line in process.stdout:
            if any(flag in line for flag in ("[Goldenrock terrain]", "ERROR", "Pack Stack", "Server started", "Quit correctly")):
                print(line, end="", flush=True)
            output.put(line)
        output.put(None)

    Thread(target=read, daemon=True).start()

    def expect(*patterns):
        while True:
            try:
                line = output.get(timeout=85)
            except Empty as exc:
                raise RuntimeError("Timed out reading Bedrock output.") from exc
            if line is None:
                raise RuntimeError("Bedrock stopped before the expected result")
            if any(p in line for p in patterns):
                return line
            if "[Scripting][error]" in line or "ERROR] [Scripting]" in line or "[Goldenrock terrain] ERROR" in line:
                raise RuntimeError(line.strip())

    try:
        expect("[Goldenrock terrain] LOADED")
        if match:
            for cmd, result in commands:
                if cmd:
                    process.stdin.write(cmd+"\n")
                    process.stdin.flush()
                if result:
                    expect(result)
        else:
            process.stdin.write(commands+"\n"); process.stdin.flush()
            outcome = expect("PREFILL READY", "PREFILL CHECKPOINT", "Native bake tiles did not finish loading")
            if "PREFILL READY" in outcome:
                process.stdin.write("tickingarea list all-dimensions\n");process.stdin.flush()
                expect("No ticking areas exist")
                return True
            return False
    finally:
        if process.poll() is None:
            process.stdin.write("stop\n");process.stdin.flush()
            process.wait(timeout=40)


def package_world(world, filename):
    db = world / "db"
    current = (db / "CURRENT").read_text().strip()
    if not re.fullmatch(r"MANIFEST-\d+", current) or not (db/current).is_file():
        raise ValueError("World database has no active manifest")
    files = {name: world/name for name in
             ("level.dat", "levelname.txt", "world_behavior_packs.json", "world_resource_packs.json")}
    for label in ("behavior", "resource"):
        for path in (world/f"{label}_packs").rglob("*"):
            if path.is_file():
                if path.suffix == ".mcstructure" and path.parent.name != "grstarter":
                    raise ValueError("Build-only terrain structures must not ship")
                files[path.relative_to(world).as_posix()] = path
    for path in db.iterdir():
        if path.name == "CURRENT" or re.fullmatch(r"MANIFEST-\d+|\d+\.(ldb|sst|log)",path.name):
            files["db/"+path.name] = path
    files["world_icon.jpeg"] = ROOT / "assets/world_icon.jpeg"
    with ZipFile(filename,"w",ZIP_DEFLATED) as out:
        for name,path in sorted(files.items()):
            out.write(path,name)
    with ZipFile(filename) as archive:
        if archive.testzip() is not None or sorted(archive.namelist())!=sorted(files):
            raise ValueError("World archive integrity check failed")



def queue_probe_assets(bp):
    """Append only to a disposable test world's private pack copy."""
    with (bp/"scripts"/"world"/"terrain"/"runtime.js").open("a") as script:
        script.write(r"""
system.afterEvents.scriptEventReceive.subscribe(event=>{
  if(event.id!=='grlive:queueprobe')return;
  void(async()=>{
    const result={};
    const d=world.getDimension(ID), mgr=world.structureManager, areaMgr=world.tickingAreaManager;
    const first={x:8192,y:64,z:8192}, second={x:8224,y:64,z:8192}, id='grprobe:queue_area';
    const names=['grprobe:kept','grprobe:changed'], structures=[];
    const loc={x:0,y:0,z:0}, stone=BlockPermutation.resolve('minecraft:stone'), gold=BlockPermutation.resolve('minecraft:gold_block');
    const isLoaded=pos=>d.isChunkLoaded(pos);
    try{
      result.loadedBefore=[isLoaded(first),isLoaded(second)];
      if(result.loadedBefore.some(Boolean)){result.invalid='probe locations already writable';return;}
      for(const name of names)structures.push(mgr.createEmpty(name,{x:1,y:1,z:1}));
      for(const tile of structures)tile.setBlockPermutation(loc,stone);
      try{
        mgr.place(structures[0],d,first,{includeEntities:false});
        mgr.place(structures[1],d,second,{includeEntities:false});
        result.submitted=true;
      }catch(e){result.submitError=String(e);return;}
      structures[1].setBlockPermutation(loc,gold);
      for(let i=0;i<20;i++)await wait();
      result.loadedWithoutTicket=[isLoaded(first),isLoaded(second)];
      let timer;
      try{
        const timeout=new Promise((_,reject)=>{timer=system.runTimeout(()=>reject(Error('queued test ticket timed out')),150);});
        await Promise.race([areaMgr.createTickingArea(id,{dimension:d,from:first,to:{...second,x:second.x+15,z:second.z+15}}),timeout]);
      }finally{system.clearRun(timer);}
      result.loadedAfterTicket=[isLoaded(first),isLoaded(second)];
      const read=pos=>d.getBlock(pos)?.typeId??null;
      result.atTicket=[read(first),read(second)];
      for(let i=0;i<20;i++)await wait();
      result.after20=[read(first),read(second)];
    }catch(e){result.error=String(e);}
    finally{
      if(areaMgr?.hasTickingArea(id))areaMgr.removeTickingArea(id);
      for(const tile of structures)mgr.delete(tile);
      log('QUEUE PROBE '+JSON.stringify(result));
    }
  })();
});
""")


def main():
    seed = seed_number(os.getenv("WORLD_SEED") or "gargamel")
    radius = int(os.getenv("WORLD_RADIUS", "24"))
    if not 2 <= radius <= 24:
        raise ValueError("WORLD_RADIUS must be between 2 and 24")
    name = "Golden Age Beta Terrain"
    with tempfile.TemporaryDirectory(prefix="goldenrock-world-") as tmp:
        run = get_bds(Path(tmp))
        config = (f"level-name=GoldenrockBake\nlevel-seed={seed}\nallow-cheats=true\nonline-mode=false\n"
                  "server-port=19420\nserver-portv6=19421\ncontent-log-file-enabled=true\n"
                  "emit-server-telemetry=false\nview-distance=24\n")
        (run/"server.properties").write_text(config)
        for site, command, expected in (
            ("GoldenrockMountain", "scriptevent grlive:mountainprobe", "MOUNTAIN PASS"),
            ("GoldenrockMountainFaces", "scriptevent grlive:mountainprobe faces", "MOUNTAIN PASS"),
            ("GoldenrockWarmGargamel", "scriptevent grlive:warmprobe gargamel", "WARM PASS"),
            ("GoldenrockWarmRandom", "scriptevent grlive:warmprobe 918247736932172523", "WARM PASS"),
            ("GoldenrockWarmSecond", "scriptevent grlive:warmprobe -351748306235158001", "WARM PASS"),
            ("GoldenrockBalancedA", "scriptevent grlive:warmprobe balanced 918247736932172523", "WARM PASS"),
            ("GoldenrockBalancedB", "scriptevent grlive:warmprobe balanced -351748306235158001", "WARM PASS"),
            ("GoldenrockWriterVolumes", "scriptevent grlive:writerbench volumes", "WRITER BENCH"),
            ("GoldenrockWriterStructure", "scriptevent grlive:writerbench structure", "WRITER BENCH"),
            ("GoldenrockWriterCached", "scriptevent grlive:writerbench cached-volumes", "WRITER BENCH"),
            ("GoldenrockWriterCachedNative", "scriptevent grlive:writerbench cached-structure", "WRITER BENCH"),
            ("GoldenrockWriterSlabs", "scriptevent grlive:writerbench cached-slabs", "WRITER BENCH"),
            ("GoldenrockWriterReuse", "scriptevent grlive:writerbench cached-reused", "WRITER BENCH"),
            ("GoldenrockWriterUniform", "scriptevent grlive:writerbench cached-uniform-reused", "WRITER BENCH"),
            ("GoldenrockWriterVein", "scriptevent grlive:writerbench cached-uniform-vein-reused", "WRITER BENCH"),
            ("GoldenrockWriterVeinAgain", "scriptevent grlive:writerbench cached-uniform-vein-reused", "WRITER BENCH"),
            ("GoldenrockWriterUniformAgain", "scriptevent grlive:writerbench cached-uniform-reused", "WRITER BENCH"),
        ):
            probe_world = run/"worlds"/site
            probe_world.mkdir(parents=True)
            (probe_world/"level.dat").write_bytes(metadata(seed,site))
            pack_refs(BUILD/"packs",probe_world)
            (run/"server.properties").write_text(config.replace("GoldenrockBake",site))
            bds(run,[(command,expected)],match=True)
        if os.getenv("WORLD_RADIUS") == "3":
            for mode in ("phased","faces","profile"):
                if mode=="profile" and os.getenv("GOLDENROCK_LEGACY_PROFILE_WALK")!="1":
                    continue
                walk_world=run/"worlds"/("GoldenrockWalking-"+mode)
                walk_world.mkdir(parents=True)
                raw=metadata(918247736932172523,"Goldenrock Walking")
                # Fresh pack-only saves start at tick zero; the fixture has a saved clock.
                for key in ("Time","currentTick"):
                    value=b"\x04"+text(key)
                    off=raw.index(value)+len(value)
                    raw=raw[:off]+bytes(8)+raw[off+8:]
                (walk_world/"level.dat").write_bytes(raw)
                pack_refs(BUILD/"packs",walk_world)
                walk_probe_assets(walk_world/"behavior_packs"/"BP","phased" if mode=="profile" else mode,expect_skyline=True)
                (run/"server.properties").write_text(config.replace("GoldenrockBake","GoldenrockWalking-"+mode))
                start_walk="execute in overworld positioned 0 150 0 run gametest run grwalk:stream"
                if mode=="profile":
                    before=set(run.rglob("*.cpuprofile"))
                    bds(run,[(start_walk,"PLAYER ARRIVED"),("script profiler start",None),
                             ("","WALK COVERAGE"),("script profiler stop",None)],match=True)
                    profiles=sorted(set(run.rglob("*.cpuprofile"))-before)
                    if profiles:
                        subprocess.run(["node","scripts/analyze-profile.mjs",str(profiles[-1]),"12"],cwd=ROOT,check=True)
                    else:
                        print("PROFILE UNAVAILABLE: server did not export a CPU profile",flush=True)
                else:
                    bds(run,[(start_walk,"WALK COVERAGE")],match=True)
        if os.getenv("GOLDENROCK_LONG_WALK")=="1":
            queue_world=run/"worlds"/"GoldenrockQueueProbe"
            queue_world.mkdir(parents=True)
            (queue_world/"level.dat").write_bytes(metadata(seed,"Goldenrock Queue Probe"))
            pack_refs(BUILD/"packs",queue_world)
            queue_probe_assets(queue_world/"behavior_packs"/"BP")
            (run/"server.properties").write_text(config.replace("GoldenrockBake","GoldenrockQueueProbe"))
            bds(run,[("scriptevent grlive:queueprobe","QUEUE PROBE")],match=True)
            if os.getenv("GOLDENROCK_HORIZON_TEST","0")=="1":
                for radius_limit, pinned in ((4,False),(8,False),(8,True)):
                    label=f"GoldenrockHorizon-{radius_limit}"+("-ticket" if pinned else "")
                    scene=run/"worlds"/label
                    scene.mkdir(parents=True)
                    raw=metadata(918247736932172523,label)
                    for key in ("Time","currentTick"):
                        value=b"\x04"+text(key)
                        off=raw.index(value)+len(value)
                        raw=raw[:off]+bytes(8)+raw[off+8:]
                    (scene/"level.dat").write_bytes(raw)
                    pack_refs(BUILD/"packs",scene)
                    walk_probe_assets(scene/"behavior_packs"/"BP","phased",long_run=True,horizon=radius_limit,horizon_pin=pinned,stream_windows=False)
                    (run/"server.properties").write_text(config.replace("GoldenrockBake",label))
                    bds(run,[("execute in overworld positioned 0 150 0 run gametest run grwalk:stream","HORIZON RESULT")],match=True)
            label="GoldenrockAlternateAuto"
            alternate=run/"worlds"/label
            alternate.mkdir(parents=True)
            raw=metadata(-351748306235158001,label)
            for key in ("Time","currentTick"):
                value=b"\x04"+text(key)
                off=raw.index(value)+len(value)
                raw=raw[:off]+bytes(8)+raw[off+8:]
            (alternate/"level.dat").write_bytes(raw)
            pack_refs(BUILD/"packs",alternate)
            walk_probe_assets(alternate/"behavior_packs"/"BP","phased",expect_skyline=True)
            (run/"server.properties").write_text(config.replace("GoldenrockBake",label))
            bds(run,[("execute in overworld positioned 0 150 0 run gametest run grwalk:stream","SKYLINE AUTO PASS")],match=True)
            if os.getenv("GOLDENROCK_ADAPTIVE_ARRIVAL_AB","1")=="1":
                for candidate_seed in (918247736932172523,-351748306235158001):
                    label=f"GoldenrockAdaptiveArrival-{candidate_seed}"
                    scene=run/"worlds"/label
                    scene.mkdir(parents=True)
                    raw=metadata(candidate_seed,label)
                    for key in ("Time","currentTick"):
                        value=b"\x04"+text(key)
                        off=raw.index(value)+len(value)
                        raw=raw[:off]+bytes(8)+raw[off+8:]
                    (scene/"level.dat").write_bytes(raw)
                    pack_refs(BUILD/"packs",scene)
                    bp=scene/"behavior_packs"/"BP"
                    walk_probe_assets(bp,"phased",expect_skyline=True)
                    with (bp/"scripts"/"world"/"terrain"/"runtime.js").open("a") as script:
                        script.write("\nadaptiveArrivalBudget=true;\n")
                    (run/"server.properties").write_text(config.replace("GoldenrockBake",label))
                    bds(run,[("execute in overworld positioned 0 150 0 run gametest run grwalk:stream","SKYLINE AUTO PASS")],match=True)
            camera_modes=(False,True) if os.getenv('GOLDENROCK_CAMERA_STRIP_AB')=='1' else (False,)
            walk_modes=[(ticket,False) for ticket in camera_modes]
            if os.getenv("GOLDENROCK_SPLIT_POPULATION_AB")=="1":
                walk_modes.append((False,True))
            for camera_ticket,split_pop in walk_modes:
                label="GoldenrockLongWalk-"+("split" if split_pop else "camera" if camera_ticket else "forward")
                walk_world=run/"worlds"/label
                walk_world.mkdir(parents=True)
                raw=metadata(918247736932172523,label)
                for key in ("Time","currentTick"):
                    value=b"\x04"+text(key)
                    off=raw.index(value)+len(value)
                    raw=raw[:off]+bytes(8)+raw[off+8:]
                (walk_world/"level.dat").write_bytes(raw)
                pack_refs(BUILD/"packs",walk_world)
                walk_probe_assets(walk_world/"behavior_packs"/"BP","phased",long_run=True,stream_windows=True,camera_strip=camera_ticket,profile_stages=True,split_population=split_pop)
                (run/"server.properties").write_text(config.replace("GoldenrockBake",label))
                start="execute in overworld positioned 0 150 0 run gametest run grwalk:stream"
                bds(run,[(start,"WALK COVERAGE")],match=True)
                if (camera_ticket,split_pop)==walk_modes[-1]:
                    bds(run,[("scriptevent grlive:replaycontrol on","REPLAY CONTROL ENABLED"),
                             (start,"WALK COVERAGE")],match=True)
        (run/"server.properties").write_text(config)
        world = run/"worlds/GoldenrockBake"
        world.mkdir(parents=True)
        (world/"level.dat").write_bytes(metadata(seed,name))
        (world/"levelname.txt").write_text(name)
        pack_refs(BUILD/"packs",world)
        bp = world / "behavior_packs/BP"
        subprocess.run(["node", "scripts/prepare-beta-bake.mjs", str(bp), str(seed), str(radius)],
                       cwd=ROOT,check=True)
        for _ in range(22):
            if bds(run,f"scriptevent grlive:prefill {seed} {radius} 7 native"):
                break
        else:
            raise RuntimeError("Prepared world did not complete.")
        shutil.rmtree(bp/"structures/grbake")
        filename=BUILD/"Golden-Age-Beta.mcworld"
        package_world(world,filename)
        verify = run/"worlds/GoldenrockVerify"
        with ZipFile(filename) as out:
            out.extractall(verify)
        (run/"server.properties").write_text(config.replace("GoldenrockBake","GoldenrockVerify"))
        tests=[("scriptevent grlive:arrivalprobe","ARRIVAL PASS")]
        if seed == -1623774494:
            tests.append(("scriptevent grlive:populationprobe","POPULATION PASS"))
        tests += [(f"scriptevent grlive:prefill {seed} {radius}",'"newChunks":0'),
                  (f"scriptevent grlive:probe {seed} {radius+1}",f'"cx":{radius+1}'),
                  ("scriptevent grlive:nether","NATIVE NETHER PASS")]
        bds(run,tests,match=True)
        print(filename, filename.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
