import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {BetaTerrain,blockIndex} from '../build/js/world/terrain/terrain.js';
import {BetaCaves} from '../build/js/world/terrain/caves.js';
import {BetaPopulation} from '../build/js/world/terrain/population.js';
import {betaSeed} from '../build/js/world/terrain/java-random.js';

const [pack,input='gargamel',r='24',selection]=process.argv.slice(2);
const radius=Number(r);
if(!pack||!Number.isInteger(radius)||radius<2||radius>64)throw Error('pack directory, seed, radius 2..64');
const namespace=process.argv[6]||'grbake';
if(!['grbake','grstarter'].includes(namespace))throw Error('Unknown structure namespace');
const out=path.join(pack,'structures',namespace); mkdirSync(out,{recursive:true});
const seed=betaSeed(input),terrain=new BetaTerrain(seed,true),caves=new BetaCaves(seed,true), population=new BetaPopulation(seed,terrain);
const names=new Map([[0,'air'],[1,'stone'],[2,'grass_block'],[3,'dirt'],[7,'bedrock'],
  [9,'water'],[10,'lava'],[12,'sand'],[13,'gravel'],[14,'gold_ore'],[15,'iron_ore'],[16,'coal_ore'],[17,'oak_log'],[18,'oak_leaves'],[21,'lapis_ore'],[24,'sandstone'],[56,'diamond_ore'],[73,'redstone_ore'],[79,'ice'],[130,'birch_log'],[131,'birch_leaves'],[132,'spruce_log'],[133,'spruce_leaves'],[134,'ga:granite'],[135,'ga:diorite']]);
const ids=new Map(Array.from(names.keys(),(k,i)=>[k,i]));
const one=(n)=>Buffer.from([n]);
const int=(n)=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
const string=s=>{const b=Buffer.from(s);const len=Buffer.alloc(2);len.writeUInt16LE(b.length);return Buffer.concat([len,b]);};
const tag=(kind,name,value)=>Buffer.concat([one(kind),string(name),value]);
const compound=(...body)=>Buffer.concat([...body,one(0)]);
const list=(kind,items)=>Buffer.concat([one(kind),int(items.length),...items]);
const palette=Array.from(names.values(),name=>compound(
  tag(8,'name',string(name.includes(':')?name:'minecraft:'+name)),
  tag(10,'states',name==='water'||name==='lava'?compound(tag(3,'liquid_depth',int(0))):
    name.endsWith('_log')?compound(tag(8,'pillar_axis',string('y'))):
    name.endsWith('_leaves')?compound(tag(1,'persistent_bit',one(0)),tag(1,'update_bit',one(0))):compound()),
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
const coords=selection?JSON.parse(readFileSync(selection,'utf8')):Array.from({length:(2*radius+1)**2},(_,i)=>[Math.floor(i/(2*radius+1))-radius,i%(2*radius+1)-radius]);
for(const [x,z] of coords)
  writeFileSync(path.join(out,`chunk_${x+32}_${z+32}.mcstructure`),structure(population.populate(x,z,caves.carve(x,z,terrain.surface(x,z)))));
console.log(`Prepared ${coords.length} temporary native tiles from seed ${seed}`);
