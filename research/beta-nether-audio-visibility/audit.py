"""Inspect behavior and official asset names only; nothing is bundled or uploaded."""
import json
from pathlib import Path
import re
import subprocess
import sys
from zipfile import ZipFile

from get_reference_client import fetch

path = Path(sys.argv[1])
launcher = json.loads(fetch("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"))
meta = json.loads(fetch(next(x["url"] for x in launcher["versions"] if x["id"] == "b1.7.3")))
index = json.loads(fetch(meta["assetIndex"]["url"]))
music = [name for name in sorted(index["objects"]) if "/music/" in ("/" + name)]
print("MOJANG BETA MUSIC ASSET PATHS", music)

with ZipFile(path) as jar:
    candidates = [c[:-6].replace("/", ".") for c in jar.namelist()
                  if c.endswith(".class") and b"BgMusic" in jar.read(c)
                  and b"SoundSystem" in jar.read(c)]
assert len(candidates) == 1, candidates
dump = subprocess.check_output(["javap", "-c", "-p", "-classpath", str(path), candidates[0]], text=True)
methods = re.split(r"\n  (?=\S)", dump)
play = [m for m in methods if "String BgMusic" in m and "backgroundMusic" in m]
assert len(play) == 1, [m.splitlines()[0] for m in play]
m = play[0]
assert "java/util/Random.nextInt" in m
assert "net/minecraft/client/Minecraft" not in m, "Unexpected world-aware dependency"
assert "6000" in m and "12000" in m, "Unexpected gameplay interval"
print("JAVA BETA GAMEPLAY MUSIC: single random background selector, no game/world dependency, 6000-17999 tick pause")

probe = Path(__file__).with_name("Brightness.java")
subprocess.run(["java", "-cp", str(path), str(probe)], check=True)
