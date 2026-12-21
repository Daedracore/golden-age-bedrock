"""Acquire and verify the pinned server archive used by disposable Bedrock tests."""

import hashlib
import json
import shutil
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

TOKEN_URL = "https://auth.docker.io/token?service=registry.docker.io&scope=repository:mbentley/minecraft:pull"
TRANSIENT_STATUS = frozenset((400, 408, 429, 500, 502, 503, 504))


def download_bds_layer(digest, destination, *, open_url=urlopen, pause=sleep):
    blob = f"https://registry-1.docker.io/v2/mbentley/minecraft/blobs/sha256:{digest}"
    delays = (1, 3)
    for attempt in range(len(delays) + 1):
        try:
            with open_url(TOKEN_URL, timeout=25) as response:
                token = json.load(response)["token"]
            authorization = Request(blob, headers={"Authorization": f"Bearer {token}"})
            with open_url(authorization, timeout=90) as response, destination.open("wb") as output:
                shutil.copyfileobj(response, output)
        except HTTPError as error:
            # Refresh the token and signed storage URL on a transient registry response.
            if error.code not in TRANSIENT_STATUS or attempt >= len(delays):
                raise
            pause(delays[attempt])
        except (URLError, TimeoutError):
            if attempt >= len(delays):
                raise
            pause(delays[attempt])
        else:
            with destination.open("rb") as downloaded:
                if hashlib.file_digest(downloaded, "sha256").hexdigest() != digest:
                    raise RuntimeError("Bedrock server download checksum mismatch.")
            return
