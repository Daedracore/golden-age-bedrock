"""Export a stopped Goldenrock BDS world plus only its linked packs."""
import hashlib
import json
import pathlib
import re
import struct
import sys
import zipfile
world, bp, rp, output = map(pathlib.Path, sys.argv[1:])
files = {}
for item in ('level.dat', 'levelname.txt', 'world_behavior_packs.json', 'world_resource_packs.json'):
    files[item] = world / item
for kind, pack in (('behavior', bp), ('resource', rp)):
    header = json.loads((pack/'manifest.json').read_bytes())['header']
    links = json.loads((world/f'world_{kind}_packs.json').read_bytes())
    if links != [{'pack_id': header['uuid'], 'version': header['version']}]:
        raise SystemExit(f'Incorrect {kind} pack link')
    for item in pack.rglob('*'):
        if item.is_file():
            if item.is_symlink():
                raise SystemExit('Pack contains a symlink')
            files[f'{kind}_packs/{pack.name}/{item.relative_to(pack).as_posix()}'] = item
level = (world/'level.dat').read_bytes()
if len(level)<8 or struct.unpack_from('<I',level,4)[0]!=len(level)-8:
    raise SystemExit('Invalid Bedrock level.dat')
db = world/'db'
current = (db/'CURRENT').read_text().strip()
if not re.fullmatch(r'MANIFEST-\d+',current) or not (db/current).is_file():
    raise SystemExit('Invalid LevelDB CURRENT manifest')
for item in db.iterdir():
    if item.is_file() and (item.name=='CURRENT' or re.fullmatch(r'(?:MANIFEST-\d+|\d+\.(?:ldb|sst|log))',item.name)):
        if item.is_symlink():
            raise SystemExit('World database contains a symlink')
        files['db/'+item.name] = item
if not any(re.fullmatch(r'db/\d+\.(?:ldb|sst|log)', name) for name in files):
    raise SystemExit('No world chunks found')
with zipfile.ZipFile(output,'x',compression=zipfile.ZIP_DEFLATED) as archive:
    for name,p in sorted(files.items()):
        archive.write(p,name)
with zipfile.ZipFile(output) as archive:
    if archive.testzip() is not None or set(archive.namelist())!=set(files):
        raise SystemExit('Invalid archive')
    for name,p in files.items():
        if archive.read(name)!=p.read_bytes():
            raise SystemExit(f'World changed while packaging: {name}')
print(f'{output.name}: {len(files)} entries; {output.stat().st_size} bytes; SHA256 {hashlib.sha256(output.read_bytes()).hexdigest()}')
