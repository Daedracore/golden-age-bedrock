from pathlib import Path
import json,zipfile,uuid,struct
w=Path('research/device')
z=zipfile.ZipFile('build/Golden-Age-Legacy.mctemplate')
files={f:z.read(f) for f in z.namelist() if f.startswith(('behavior_packs/','resource_packs/','world_'))}
for f in (w/'db').iterdir(): files['db/'+f.name]=f.read_bytes()
def put(k,a): files[k]=json.dumps(a).encode()
def load(k):return json.loads(files[k])
raw=(w/'level.dat').read_bytes()
name=b'Golden Age - Device Test'
old=b'\x08\x09\x00LevelName'
i=raw.index(old)+len(old)
size=struct.unpack('<H',raw[i:i+2])[0]
b=raw[8:i]+struct.pack('<H',len(name))+name+raw[i+2+size:]
files['level.dat']=raw[:4]+struct.pack('<I',len(b))+b
files['levelname.txt']=name
for k,label in [('RP','resource'),('BP','behavior')]:
 p=label+'_packs/'+k+'/manifest.json'
 a=load(p)
 for entry in [a['header']]+a['modules']:entry['uuid']=str(uuid.uuid4())
 a['header']['name']='Golden Age Device Test '+k
 if k=='RP':rp=a['header']['uuid']
 else:
  for dep in a['dependencies']:
   if 'uuid' in dep:dep['uuid']=rp
   else:dep['version']=dep['version'].removesuffix('-beta').replace('2.13.0','2.12.0').replace('2.5.0','2.4.0')
  a['modules'][1]['entry']='scripts/device.js'
 put(p,a)
 put('world_'+label+'_packs.json',[dict(pack_id=a['header']['uuid'],version=a['header']['version'])])
put('resource_packs/RP/texts/languages.json',['en_US'])
files['resource_packs/RP/texts/en_US.lang']+=b'\nga.device.active=Resources ON\n'
p='behavior_packs/BP/scripts/core/eventBus.js'
files[p]=files[p].replace(b'world.beforeEvents.playerPlaceBlock.subscribe',b'world.beforeEvents.playerPlaceBlock?.subscribe').replace(b'world.afterEvents.chatSend.subscribe',b'world.afterEvents.chatSend?.subscribe')
files['behavior_packs/BP/scripts/device.js']=b'''import {world,system} from "@minecraft/server";
import "./main.js";
const seen=new Set();
system.runInterval(()=>{
 for(const player of world.getAllPlayers()){
  if(seen.has(player.id)) continue;
  const range=world.getDimension("overworld").heightRange;
  const msg={rawtext:[{text:"Golden Age | Scripts ON | "},{translate:"ga.device.active"},{text:" | Y "+range.min+" to "+(range.max-1)}]};
  player.onScreenDisplay.setTitle("Golden Age",{subtitle:msg,fadeInDuration:5,stayDuration:160,fadeOutDuration:20});
  player.sendMessage(msg);
  seen.add(player.id);
 }
},40);
console.warn("Golden Age device test initialized");
'''
with zipfile.ZipFile('build/Golden-Age-Device.mcworld','w',8) as o:
 for k,v in files.items():o.writestr(k,v)
with zipfile.ZipFile('build/Golden-Age-Device.mcworld') as o:
 assert o.testzip() is None
# Use distinct identities so manual packs can coexist with the world.
for k,label in [('RP','resource'),('BP','behavior')]:
 prefix=label+'_packs/'+k+'/'
 a=load(prefix+'manifest.json')
 for entry in [a['header']]+a['modules']:entry['uuid']=str(uuid.uuid4())
 a['header']['name']='Golden Age Manual '+label.title()
 if k=='RP':rp=a['header']['uuid']
 else:next(d for d in a['dependencies'] if 'uuid' in d)['uuid']=rp
 put(prefix+'manifest.json',a)
 path='build/Golden-Age-'+label.title()+'.mcpack'
 with zipfile.ZipFile(path,'w',8) as o:
  for key,data in files.items():
   if key.startswith(prefix):o.writestr(key[len(prefix):],data)
 with zipfile.ZipFile(path) as o:assert o.testzip() is None and 'manifest.json' in o.namelist()
