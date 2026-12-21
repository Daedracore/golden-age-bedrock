"""Package a seed-neutral setup template and versioned Bedrock imports."""
from io import BytesIO
from pathlib import Path
import argparse
import hashlib
import json
import shutil
import struct
from zipfile import ZipFile, ZIP_DEFLATED
from uuid import UUID, uuid5
from nether_preview_packaging import PREVIEW_LABEL, preview_enabled, release_version, RETAIL_IDS, pack_archive_name


def nbt_name(value):
    encoded=value.encode()
    return struct.pack("<H",len(encoded))+encoded


def patch_metadata(raw,name,blank):
    data=raw[8:]
    assert len(data)==struct.unpack_from("<I",raw,4)[0]
    label=b"\x08"+nbt_name("LevelName")
    assert data.count(label)==1
    start=data.index(label)+len(label)
    size=struct.unpack_from("<H",data,start)[0]
    data=data[:start]+nbt_name(name)+data[start+2+size:]
    if blank:
        for key in ("Time","currentTick","RandomSeed"):
            tag=b"\x04"+nbt_name(key)
            assert data.count(tag)==1,key
            start=data.index(tag)+len(tag)
            data=data[:start]+bytes(8)+data[start+8:]
    assert b"\x01"+nbt_name("gametest")+b"\x01" in data, "Beta APIs are required"
    return raw[:4]+struct.pack("<I",len(data))+data


def preview_addon(addon,destination):
    # Manifest v3 pack settings are experimental. Keep the standard format-2 import separate.
    with ZipFile(addon) as source, ZipFile(destination,"w",ZIP_DEFLATED) as out:
        out.writestr("Golden-Age-RP.mcpack",source.read("Golden-Age-RP.mcpack"))
        with ZipFile(BytesIO(source.read("Golden-Age-BP.mcpack"))) as original:
            bp=json.loads(original.read("manifest.json"))
            bp["format_version"]=3
            bp["header"]["name"]+=" (Preview settings)"
            for entry in [bp["header"],*bp["modules"],*bp["dependencies"]]:
                for key in ("version","min_engine_version"):
                    if isinstance(entry.get(key),list):
                        entry[key]=".".join(map(str,entry[key]))
            bp["settings"]=[{
                "type":"dropdown","name":"goldenrock:beta_seed","text":"Beta terrain seed",
                "default":"world","options":[
                    {"name":"world","text":"Use world seed"},
                    {"name":"gargamel","text":"Gargamel (fast start)"},
                ],
            }]
            buffer=BytesIO()
            with ZipFile(buffer,"w",ZIP_DEFLATED) as preview:
                for name in original.namelist():
                    preview.writestr(name,json.dumps(bp) if name=="manifest.json" else original.read(name))
            out.writestr("Golden-Age-BP.mcpack",buffer.getvalue())


def package(addon,ready,destination,preview=False):
    destination.mkdir(exist_ok=True,parents=True)
    assets={}
    versions=[]
    retail=release_version()
    with ZipFile(addon) as outer:
        for kind,scope in (("BP","behavior"),("RP","resource")):
            with ZipFile(BytesIO(outer.read(pack_archive_name(kind)))) as pack:
                assert pack.testzip() is None
                header=json.loads(pack.read("manifest.json"))["header"]
                versions.append(header["version"])
                if retail:
                    assert header["uuid"] == RETAIL_IDS[kind]
                    assert header["version"] == retail[1]
                    assert header["name"] == f"Goldenrock {retail[0]} {kind}"
                assets[f"world_{scope}_packs.json"]=json.dumps([
                    {"pack_id":header["uuid"],"version":header["version"]},
                ]).encode()
                for entry in pack.namelist():
                    assets[f"{scope}_packs/{kind}/{entry}"]=pack.read(entry)
    version=versions[0]
    assert versions[1]==version
    label=retail[0] if retail else ".".join(map(str,version))
    is_nether_preview=preview_enabled()
    if is_nether_preview:
        # Prevent accidentally repackaging a retail addon under a preview label.
        for entry in ("behavior_packs/BP/manifest.json", "resource_packs/RP/manifest.json"):
            assert PREVIEW_LABEL in json.loads(assets[entry])["header"]["name"]
    suffix="-Nether-Preview" if is_nether_preview else ""
    base=f"Goldenrock-{label}{suffix}"
    template_version=version if retail else [version[0],version[1],max(version[2],1)]
    template_label=retail[0] if retail else ".".join(map(str,template_version))
    title=(f"Goldenrock {template_label} - {PREVIEW_LABEL}" if is_nether_preview
           else f"Goldenrock {template_label} - New World")
    # Windows can reject a newer version of a template sharing the same import UUID.
    # Salt the template only; existing worlds continue to use the same BP/RP IDs.
    fingerprint=hashlib.sha256(addon.read_bytes()).hexdigest()
    header_id=str(uuid5(UUID("5ed877ef-a4be-4391-b29f-50675f7d3b1e"),template_label+":"+fingerprint))
    module_id=str(uuid5(UUID("efc22f5d-fc91-4daa-922c-e83c30b875b9"),template_label+":"+fingerprint))
    manifest={
        "format_version":2,
        "header":{"name":title,"description":"Set up a new world with both Goldenrock packs and Beta APIs.",
                  "version":template_version,"base_game_version":[1,26,70],"lock_template_options":False,
                  "uuid":header_id,"allow_random_seed":True},
        "modules":[{"type":"world_template","version":template_version,"uuid":module_id}],
    }
    if not is_nether_preview:
        shutil.copyfile(addon,destination/f"{base}.mcaddon")
        if preview:
            preview_addon(addon,destination/f"{base}-Preview-Settings.mcaddon")
    template_suffix=suffix or "-New-World"
    path=destination/f"Goldenrock-{template_label}{template_suffix}.mctemplate"
    with ZipFile(ready) as world, ZipFile(path,"w",ZIP_DEFLATED) as template:
        raw=world.read("level.dat")
        template.writestr("level.dat",patch_metadata(raw,title,True))
        template.writestr("levelname.txt",title)
        template.writestr("manifest.json",json.dumps(manifest))
        template.writestr("texts/en_US.lang",f"pack.name={title}\npack.description=New Beta world with both Goldenrock packs enabled.\n")
        template.writestr("texts/languages.json",json.dumps(["en_US"]))
        template.writestr("pack_icon.png",assets["resource_packs/RP/pack_icon.png"])
        template.writestr("world_icon.jpeg",world.read("world_icon.jpeg"))
        for name,data in assets.items():
            template.writestr(name,data)
    with ZipFile(path) as template:
        assert template.testzip() is None
        assert not any(name.startswith("db/") for name in template.namelist())
        header=json.loads(template.read("manifest.json"))["header"]
        assert header["allow_random_seed"] and not header["lock_template_options"]
        assert header["name"] == title and header["base_game_version"] == [1,26,70]
    # The Nether preview is only for a fresh world, not for installing over a save.
    if is_nether_preview:
        print(path)
        return
    # Keep the prebuilt world as a separate fallback, never as the setup template.
    if retail:
        with ZipFile(ready) as world:
            assert "db/CURRENT" in world.namelist(), "Release must include a real saved world"
            for entry,data in assets.items():
                assert world.read(entry)==data, f"Stale world pack asset: {entry}"
    ready_title=f"Goldenrock {label} - {'Ready World' if retail else 'Prebuilt'}"
    with ZipFile(ready) as world, ZipFile(destination/f"{base}-Prebuilt.mcworld","w",ZIP_DEFLATED) as out:
        out.writestr("level.dat",patch_metadata(world.read("level.dat"),ready_title,False))
        out.writestr("levelname.txt",ready_title)
        for name in world.namelist():
            if name.startswith("db/") or name=="world_icon.jpeg":
                out.writestr(name,world.read(name))
        for name,data in assets.items():
            out.writestr(name,data)
    print(path)


if __name__=="__main__":
    root=Path(__file__).resolve().parents[1]/"build"
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--addon",type=Path,default=root/"Golden-Age.mcaddon")
    parser.add_argument("--world",type=Path,default=root/"Golden-Age-Beta.mcworld")
    parser.add_argument("--out",type=Path,default=root/"releases")
    parser.add_argument("--preview-settings",action="store_true")
    a=parser.parse_args()
    package(a.addon,a.world,a.out,a.preview_settings)
