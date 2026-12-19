import {readFileSync} from 'node:fs';
import {NetherCaves} from './nether-caves.ts';
import {NetherDensity} from './nether-density.ts';

const bytesPerChunk=16*16*128, headerSize=20;
const cache=new Map();
const earlier=[];
let carvedBlocks=0;
for(const filename of process.argv.slice(2)){
  const bytes=readFileSync(filename);
  if(bytes.length!==headerSize+3*bytesPerChunk||bytes.toString('ascii',0,4)!=='GRN1')
    throw Error('Invalid three-phase reference chunk: '+filename);
  const seed=bytes.readBigInt64BE(4),cx=bytes.readInt32BE(12),cz=bytes.readInt32BE(16);
  let gen=cache.get(seed);
  if(!gen){gen={density:new NetherDensity(seed),caves:new NetherCaves(seed)};cache.set(seed,gen);}
  const base=gen.density.base(cx,cz);
  const surface=gen.density.surface(cx,cz,base.slice());
  const carved=gen.caves.carve(cx,cz,surface.slice());
  for(let i=0;i<bytesPerChunk;i++){
    if(i%128===0||i%128===127)if(carved[i]!==7)throw Error('Open bedrock cap at '+i);
    if(carved[i]!==surface[i]){
      carvedBlocks++;
      if(carved[i]!==0||![2,3,87].includes(surface[i]))throw Error('Invalid Nether carve at '+i);
    }
  }
  earlier.push({gen,cx,cz,surface,carved});
  const compared=[['density',base],['surface',surface],['caves',carved]];
  for(const [phaseId,[phase,actual]] of compared.entries()){
    const start=headerSize+phaseId*bytesPerChunk,expected=bytes.subarray(start,start+bytesPerChunk);
    let mismatches=0,first=null;
    for(let i=0;i<bytesPerChunk;i++)if(actual[i]!==expected[i]){
      mismatches++;
      first??={x:Math.floor(i/2048),y:i%128,z:Math.floor(i/128)%16,expected:expected[i],actual:actual[i]};
    }
    console.log(JSON.stringify({seed:String(seed),cx,cz,phase,mismatches,first}));
    if(mismatches)process.exitCode=1;
  }
}
if(process.argv.length<3)throw Error('Supply at least one GRN1 capture.');
for(const {gen,cx,cz,surface,carved} of earlier.reverse()){
  const repeated=gen.caves.carve(cx,cz,surface.slice());
  if(!Buffer.from(repeated).equals(carved))throw Error('Cave output depends on chunk order');
}
if(!carvedBlocks)throw Error('No cave blocks changed; capture set does not exercise carving.');
if (!process.exitCode) console.log('NETHER PROTOTYPE PASS '+JSON.stringify({chunks:earlier.length,carvedBlocks,reverseOrder:true,bedrockCaps:true}));
