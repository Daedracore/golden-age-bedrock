"""Download the original launcher input into a disposable caller-owned directory."""
import hashlib
import json
from pathlib import Path
import sys
from urllib.request import urlopen

CLIENT_SHA1 = "43db9b498cb67058d2e12d394e6507722e71bb45"


def fetch(url):
    with urlopen(url, timeout=60) as stream:
        return stream.read()


def main():
    path = Path(sys.argv[1])
    manifest = json.loads(fetch("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"))
    entry = next(row for row in manifest["versions"] if row["id"] == "b1.7.3")
    meta = fetch(entry["url"])
    if hashlib.sha1(meta).hexdigest() != entry["sha1"]:
        raise ValueError("Version metadata integrity check failed")
    client = json.loads(meta)["downloads"]["client"]
    if client["sha1"] != CLIENT_SHA1:
        raise ValueError("Unexpected b1.7.3 client identity")
    raw = fetch(client["url"])
    if len(raw) != client["size"] or hashlib.sha1(raw).hexdigest() != CLIENT_SHA1:
        raise ValueError("Client integrity check failed")
    with path.open("xb") as output:
        output.write(raw)


if __name__ == "__main__":
    main()

