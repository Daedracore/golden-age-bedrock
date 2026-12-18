"""Export the pinned 5x5 gargamel capture as 25 native Bedrock structures."""
from pathlib import Path
import argparse,hashlib,struct,json
p=argparse.ArgumentParser()
p.add_argument("fixture", type=Path)
p.add_argument("pack", type=Path)
a=p.parse_args()
src=a.fixture.read_bytes()
assert hashlib.sha256(src).hexdigest()=="2a90d8cb7766582c0e8512aa1b8bd20adb4de96de320d8eee88c108f9d16a9b1"
# Original save metadata is not part of the reference capture. Use plain
# modern blocks for legacy IDs, treating flowing liquid as source blocks.
names={0:"air",1:"stone",2:"grass_block",3:"dirt",7:"bedrock",8:"water",9:"water",
10:"lava",11:"lava",12:"sand",13:"gravel",14:"gold_ore",15:"iron_ore",16:"coal_ore",
17:"oak_log",18:"oak_leaves",21:"lapis_ore",24:"sandstone",31:"air",37:"air",
38:"air",56:"diamond_ore",73:"redstone_ore"}
U=lambda x: struct.pack("<H",x)
I=lambda x: struct.pack("<i",x)
S=lambda s: U(len(b:=s.encode("utf8")))+b
T=lambda ft,n,content: bytes([ft])+S(n)+content
C=lambda *things: b"".join(things)+b"\x00"
L=lambda ft,things: bytes([ft])+I(len(things))+b"".join(things)
palette=list(dict.fromkeys(names.values())) + ["barrier"]
mapping={k:palette.index(v) for k,v in names.items()}
def state(k):
 if k=="oak_leaves": return C(T(1,"persistent_bit",b"\x01"),T(1,"update_bit",b"\x00"))
 if k=="oak_log": return C(T(8,"pillar_axis",S("y")))
 if k in ("water","lava"): return C(T(3,"liquid_depth",I(0)))
 return C()
def section(indices):
 block_palette=[C(T(8,"name",S("minecraft:"+k)),T(10,"states",state(k)),T(3,"version",I(18168865))) for k in palette]
 content=C(
   T(9,"block_indices",L(9,[L(3,[I(v) for v in indices]),L(3,[I(-1)]*len(indices))])),
   T(9,"entities",L(10,[])),
   T(10,"palette",C(T(10,"default",C(T(9,"block_palette",L(10,block_palette)),T(10,"block_position_data",C()))))),
 )
 return T(10,"",C(T(3,"format_version",I(1)),T(9,"size",L(3,[I(16),I(128),I(16)])),
  T(10,"structure",content),T(9,"structure_world_origin",L(3,[I(0)]*3))))
out=a.pack/"structures"/"goldenrock_pilot"
out.mkdir(parents=True,exist_ok=True)
for i in range(5):
 for j in range(5):
  cells=[palette.index("barrier") if i*16+x in (0,79) or j*16+z in (0,79) else mapping[src[((i*16+x)*80+j*16+z)*128+y]] for x in range(16) for y in range(128) for z in range(16)]
  (out/f"tile_{i}_{j}.mcstructure").write_bytes(section(cells))
print("Wrote",len(list(out.glob("*.mcstructure"))),"structures")
