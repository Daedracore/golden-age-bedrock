"""Create a fresh disposable BDS world folder, from the enclosed blank metadata only."""
import argparse,struct
from pathlib import Path
here=Path(__file__).resolve().parent
parser=argparse.ArgumentParser()
parser.add_argument('output',type=Path,help='new world directory')
parser.add_argument('seed',type=int)
parser.add_argument('--base',choices=['1.13.0','1.16.0','1.17.0','current'],default='1.17.0')
a=parser.parse_args()
raw=(here.parent/'level.dat').read_bytes()
payload=raw[8:]
assert len(payload)==struct.unpack('<I',raw[4:8])[0] and payload.endswith(b'\0')
def string(s):
    return struct.pack('<H',len(s))+s.encode('ascii')
key=b'\x04'+string('RandomSeed')
assert payload.count(key+struct.pack('<q',24680))==1
payload=payload.replace(key+struct.pack('<q',24680),key+struct.pack('<q',a.seed))
assert b'baseGameVersion' not in payload
if a.base!='current':
    payload=payload[:-1]+b'\x08'+string('baseGameVersion')+string(a.base)+b'\x00'
a.output.mkdir(parents=True,exist_ok=False)
(a.output/'level.dat').write_bytes(raw[:4]+struct.pack('<I',len(payload))+payload)
(a.output/'world_behavior_packs.json').write_bytes((here/'world_behavior_packs.json').read_bytes())
