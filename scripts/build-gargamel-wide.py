"""Build a fresh Golden Age world with the compiled add-on and real seeded terrain."""
from pathlib import Path
from queue import Empty, Queue
from threading import Thread
from urllib.request import Request, urlopen
from zipfile import ZipFile, ZIP_DEFLATED
from world_version import enable_test_settings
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
                process.stdin.write(cmd+"\n"); process.stdin.flush(); expect(result)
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



WIDE_VERIFY = "\nsystem.afterEvents.scriptEventReceive.subscribe(e=>{\n  if(e.sourceEntity||e.id!=='grlive:wide_check')return;\n  system.run(async()=>{\n    try{\n      const d=world.getDimension(ID);\n      let count=0;\n      for(let x=-48;x<=48;x++)for(let z=-48;z<=48;z++){\n        if(!done(x,z))throw Error('Missing saved wide chunk '+x+','+z);\n        count++;\n      }\n      const probes=[[-48,-48],[-48,48],[48,-48],[48,48],[-48,0],[0,-48],[48,0],[0,48]];\n      let checked=0;\n      for(const [x,z] of probes){\n        await holdStartArea(d,{x,z},async()=>{\n          await waitForSavedLanding(d,200,x,z);\n          const blocks=core()(x,z);\n          let compared=0;\n          for(let a=1;a<16;a+=4)for(let b=1;b<16;b+=4)for(let y=0;y<128;y+=5){\n            const material=blocks[blockIndex(a,y,b)];\n            if(![1,2,3,7,14,15,16,21,24,56,73,134,135].includes(material))continue;\n            const label=names[material], expected=label.includes(':')?label:'minecraft:'+label;\n            if(d.getBlock(point(x,z,a,y,b))?.typeId!==expected)throw Error('Exact edge block mismatch '+[x,z,a,y,b,expected]);\n            compared++;\n          }\n          if(compared<25)throw Error('Missing terrain samples');\n          checked+=compared;\n        });\n      }\n      log('WIDE VERIFY '+JSON.stringify({savedChunks:count,edgeProbes:probes.length,edgeBlocks:checked}));\n    }catch(e){log('ERROR '+e+' '+e.stack);}\n  });\n});\n"

def main():
    seed=seed_number(os.getenv("WORLD_SEED") or "gargamel")
    radius=48
    title="Goldenrock 5.19.90 - Gargamel Wide 48" if seed==-1623774494 else f"Goldenrock 5.19.90 - Seed {seed} Wide 48"
    fname=BUILD/(title.replace(" - ","-").replace(" ","-")+".mcworld")
    with tempfile.TemporaryDirectory(prefix="goldenrock-wide-") as tmp:
        work=Path(tmp)
        run=get_bds(work)
        config=(f"level-name=GoldenrockWide\nlevel-seed={seed}\nallow-cheats=true\nonline-mode=false\n"
                "server-port=19430\nserver-portv6=19431\ncontent-log-file-enabled=true\n"
                "emit-server-telemetry=false\nview-distance=20\n")
        settings=run/"server.properties"
        settings.write_text(config)
        world=run/"worlds"/"GoldenrockWide"
        world.mkdir(parents=True)
        (world/"level.dat").write_bytes(metadata(seed,title))
        (world/"levelname.txt").write_text(title)
        pack_refs(BUILD/"packs",world)
        bp=world/"behavior_packs"/"BP"
        rp=world/"resource_packs"/"RP"
        for pack in (bp,rp):
            assert json.loads((pack/"manifest.json").read_bytes())["header"]["version"]==[5,19,90]
        runtime=bp/"scripts"/"world"/"terrain"/"runtime.js"
        stock=runtime.read_text()
        a=stock.index("async function prefill(args)")
        b=stock.index("world.afterEvents.worldLoad.subscribe",a)
        section=stock[a:b]
        for old,new in (
            ("radius > 32","radius > 64"), ("Radius must be 2 to 32","Radius must be 2 to 64"),
            ("x += 7","x += 10"), ("z += 7","z += 10"), ("x + 6","x + 9"), ("z + 6","z + 9"),
        ):
            assert old in section,old
            section=section.replace(old,new)
        runtime.write_text(stock[:a]+section+stock[b:])
        coords=[[x,z] for x in range(-radius,radius+1) for z in range(-radius,radius+1)]
        jobs=[]
        try:
            for part in range(2):
                selection=work/f"wide-coords-{part}.json"
                selection.write_text(json.dumps(coords[len(coords)*part//2:len(coords)*(part+1)//2]))
                jobs.append(subprocess.Popen(["node","scripts/prepare-beta-bake.mjs",str(bp),str(seed),str(radius),str(selection)],cwd=ROOT))
            for job in jobs:
                if job.wait()!=0:raise RuntimeError("A native terrain tile worker failed")
            assert len(list((bp/"structures"/"grbake").glob("*.mcstructure")))==9409
            for _ in range(4):
                if bds(run,f"scriptevent grlive:prefill {seed} {radius} 120 native"):
                    break
            else:
                raise RuntimeError("Wide world did not finish")
        finally:
            for job in jobs:
                if job.poll() is None:
                    job.terminate()
                    job.wait()
            runtime.write_text(stock)
            shutil.rmtree(bp/"structures"/"grbake",ignore_errors=True)
        # Ship the original compiled 5.19.90 packs, never a diagnostic script or baking structures.
        for disk in (bp,rp):
            bundled=BUILD/"packs"/disk.name
            expected=sorted(x.relative_to(bundled) for x in bundled.rglob("*") if x.is_file())
            actual=sorted(x.relative_to(disk) for x in disk.rglob("*") if x.is_file())
            assert expected==actual,disk.name
            for p in expected:
                assert (bundled/p).read_bytes()==(disk/p).read_bytes(),p
        package_world(world,fname)
        verify=run/"worlds"/"GoldenrockWideVerify"
        with ZipFile(fname) as archive:
            archive.extractall(verify)
        runtime=verify/"behavior_packs"/"BP"/"scripts"/"world"/"terrain"/"runtime.js"
        runtime.write_text(stock+WIDE_VERIFY)
        settings.write_text(config.replace("GoldenrockWide","GoldenrockWideVerify"))
        tests=[("scriptevent grlive:wide_check","WIDE VERIFY"),("scriptevent grlive:arrivalprobe","ARRIVAL PASS")]
        if seed==-1623774494:
            tests.append(("scriptevent grlive:populationprobe","POPULATION PASS"))
        tests.extend([("scriptevent grlive:nether","NATIVE NETHER PASS"),
                      ("tickingarea list all-dimensions","No ticking areas exist")])
        bds(run,tests,match=True)
        print("WIDE WORLD VERIFIED",fname,fname.stat().st_size,"bytes",flush=True)


if __name__=="__main__":
    main()
