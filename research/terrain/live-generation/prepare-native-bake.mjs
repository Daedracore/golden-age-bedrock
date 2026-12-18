import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {BetaTerrain,blockIndex} from './core/terrain.ts';
import {BetaCaves} from './core/caves.ts';
import {betaSeed} from '../java-parity/java-random.ts';

const [pack,input='gargamel',r='24']=process.argv.slice(2);
const radius=Number(r);
if(!pack||!Number.isInteger(radius)||radius<2||radius>32)throw Error('pack directory, seed, radius 2..32');
const out=path.join(pack,'structures','grbake'); mkdirSync(out,{recursive:true});
const seed=betaSeed(input),terrain=new BetaTerrain(seed),caves=new BetaCaves(seed);
const names=new Map([[0,'air'],[1,'stone'],[2,'grass_block'],[3,'dirt'],[7,'bedrock'],
  [9,'water'],[10,'lava'],[12,'sand'],[13,'gravel'],[24,'sandstone'],[79,'ice']]);
const ids=new Map(Array.from(names.keys(),(k,i)=>[k,i]));
const one=(n)=>Buffer.from([n]);
const int=(n)=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
const string=s=>{const b=Buffer.from(s);const len=Buffer.alloc(2);len.writeUInt16LE(b.length);return Buffer.concat([len,b]);};
const tag=(kind,name,value)=>Buffer.concat([one(kind),string(name),value]);
const compound=(...body)=>Buffer.concat([...body,one(0)]);
const list=(kind,items)=>Buffer.concat([one(kind),int(items.length),...items]);
const palette=Array.from(names.values(),name=>compound(
  tag(8,'name',string('minecraft:'+name)),
  tag(10,'states',name==='water'||name==='lava'?compound(tag(3,'liquid_depth',int(0))):compound()),
  tag(3,'version',int(18168865))));
const emptyLayer=Buffer.alloc(32768*4,255);
const emptyContents=tag(9,'entities',list(10,[]));
const packedPalette=tag(10,'palette',compound(tag(10,'default',compound(
  tag(9,'block_palette',list(10,palette)),tag(10,'block_position_data',compound())))));
const fixedTail=tag(9,'structure_world_origin',list(3,[int(0),int(0),int(0)]));
function structure(blocks){
  const material=Buffer.allocUnsafe(32768*4);
  let o=0;
  for(let x=0;x<16;x++) for(let y=0;y<128;y++) for(let z=0;z<16;z++){
    const id=ids.get(blocks[blockIndex(x,y,z)]);
    if(id===undefined)throw Error('Unmapped Beta block');
    material.writeInt32LE(id,o);o+=4;
  }
  const blockData=Buffer.concat([one(9),int(2),one(3),int(32768),material,one(3),int(32768),emptyLayer]);
  return tag(10,'',compound(tag(3,'format_version',int(1)),tag(9,'size',list(3,[int(16),int(128),int(16)])),
    tag(10,'structure',compound(tag(9,'block_indices',blockData),emptyContents,packedPalette)),fixedTail));
}
for(let x=-radius;x<=radius;x++)for(let z=-radius;z<=radius;z++)
  writeFileSync(path.join(out,`chunk_${x+32}_${z+32}.mcstructure`),structure(caves.carve(x,z,terrain.surface(x,z))));
console.log(`Prepared ${(2*radius+1)**2} temporary native tiles from seed ${seed}`);
