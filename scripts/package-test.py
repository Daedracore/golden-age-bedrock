"""Produce paired retail Bedrock test installers from an upstream TypeScript build."""
from pathlib import Path
from book import prepare_book
from rocks import add_rocks
from archive_assets import add_archive
from atmosphere import add_atmosphere
from nether_preview_packaging import PREVIEW_LABEL, preview_enabled, preview_pack_identity, release_version, RETAIL_IDS, pack_archive_name
import hashlib
import io, json, os, posixpath, re, zipfile

root = Path(__file__).resolve().parents[1]
out = root / "build"
revision = int(os.getenv("GITHUB_RUN_NUMBER", "0"))
release = release_version()
version = release[1] if release else [5, 20 if preview_enabled() else 19, revision]
label = release[0] if release else ".".join(map(str, version))
assert 0 <= revision < 65536



def encode(obj):
    return json.dumps(obj, indent=2).encode()


def pack(kind):
    folder = root / "packs" / kind
    files = {}
    for p in folder.rglob("*"):
        rel = p.relative_to(folder).as_posix()
        if not p.is_file() or rel.startswith("scripts/") or p.name == ".DS_Store":
            continue
        data = p.read_bytes()
        # Podzol was indistinguishable from dirt. Let the native forest
        # floor show through only while the two textures are identical.
        if (kind == "RP" and rel in {"textures/blocks/dirt_podzol_side.png",
                                     "textures/blocks/dirt_podzol_top.png"}
                and data == (p.parent / "dirt.png").read_bytes()):
            continue
        # Upstream uses the same transparent PNG to hide plants and solid
        # blocks. Opaque village walls render black. Also reveal invisible bamboo stalks.
        if (kind == "RP" and rel.startswith("textures/blocks/")
                and p.stem.startswith(("hardened_clay", "glazed_terracotta_", "stonebrick",
                                      "red_sand", "suspicious_sand_", "suspicious_gravel_",
                                      "amethyst_block", "budding_amethyst", "prismarine_",
                                      "sea_lantern", "bone_block_", "ice_packed", "blue_ice",
                                      "packed_mud", "moss_block", "raw_copper_block",
                                      "bamboo_stem", "bamboo_leaf", "bamboo_singleleaf",
                                      "bamboo_small_leaf", "bamboo_sapling"))
                and hashlib.sha256(data).hexdigest() ==
                "0894a75c00952d88e5292fbf0e5ae7fd71d00c5533b5f51f1fe69c20e564c6a2"):
            continue
        files[rel] = data
    if kind == "BP":
        prepare_book(files)
        starter = out / "starter" / "structures" / "grstarter"
        tiles = list(starter.glob("chunk_*.mcstructure"))
        assert len(tiles) == 49, "Run the starter tile build before packaging"
        for path in tiles:
            files["structures/grstarter/" + path.name] = path.read_bytes()
    else:
        # Use the retail Classic inventory and crafting layouts.
        files.pop("ui/inventory_screen.json", None)
    add_rocks(files, kind)
    add_archive(files, kind)
    manifest = json.loads(files["manifest.json"])
    if kind == "RP":
        add_atmosphere(files, manifest)
    flavor = ""
    if preview_enabled():
        preview_pack_identity(manifest)
        flavor = f" {PREVIEW_LABEL}"
    if release:
        assert manifest["header"]["uuid"] == RETAIL_IDS[kind]
    manifest["header"]["name"] = f"Goldenrock {label}{flavor} {kind}"
    for entry in [manifest["header"], *manifest["modules"]]:
        entry["version"] = version
    if kind == "BP":
        # Only ship outputs corresponding to current TypeScript inputs.
        for src in (folder / "scripts").rglob("*"):
            if src.suffix not in (".ts", ".js") or src.name.endswith(".d.ts"):
                continue
            js = src.relative_to(folder / "scripts").with_suffix(".js")
            files["scripts/" + js.as_posix()] = (out / "js" / js).read_bytes()
        for path, data in files.items():
            if path.endswith(".js"):
                for dep in re.findall(rb"""["'](\.[^"']+\.js)["']""", data):
                    assert posixpath.normpath(posixpath.join(posixpath.dirname(path), dep.decode())) in files, dep
        assert manifest["modules"][1]["entry"] in files
        runtime = files["scripts/world/terrain/runtime.js"]
        if release:
            welcome_path = "scripts/player/welcome.js"
            welcome, replaced = re.subn(
                rb'(\bVERSION:\s*")[0-9]+(?:\.[0-9]+){1,2}(")',
                rb"\g<1>" + label.removeprefix("v").encode("ascii") + rb"\g<2>",
                files[welcome_path],
            )
            assert replaced == 1 and b"Goldenrock" in welcome, "Release welcome name/version missing"
            files[welcome_path] = welcome
            assert b"./world/beta-nether/index.js" in files["scripts/main.js"]
            for entry in ("dimensions/beta_nether.json", "blocks/beta_portal.json",
                          "scripts/world/beta-nether/portal-controller.js"):
                assert entry in files, entry
        assert b"writerBench" not in runtime and b"grlive:writerbench" not in runtime, "Writer benchmark must stay test-only"
        # Native Overworld feature overrides are replaced by generator stages.
        for path in list(files):
            if path.startswith(("features/", "feature_rules/")):
                del files[path]
    return manifest, files


rp, resources = pack("RP")
bp, behavior = pack("BP")
link = next(d for d in bp["dependencies"] if "uuid" in d)
link.update(uuid=rp["header"]["uuid"], version=version)

with zipfile.ZipFile(out / "Golden-Age.mcaddon", "w", zipfile.ZIP_STORED) as addon:
    for kind, manifest, files in [("RP", rp, resources), ("BP", bp, behavior)]:
        files["manifest.json"] = encode(manifest)
        staged = out / "packs" / kind
        if staged.exists():
            import shutil
            shutil.rmtree(staged)
        with io.BytesIO() as buffer:
            with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as inner:
                for name, data in sorted(files.items()):
                    path = staged / name
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(data)
                    inner.writestr(name, data)
            packed = buffer.getvalue()
            with zipfile.ZipFile(io.BytesIO(packed)) as inner:
                assert inner.testzip() is None
                assert all(inner.read(name) == data for name, data in files.items())
            addon.writestr(pack_archive_name(kind), packed)
print("build/Golden-Age.mcaddon")
