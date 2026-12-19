import {readFileSync} from 'node:fs';
import {NetherDensity} from './nether-density.ts';

const bytesPerChunk=16*16*128, headerSize=20;
const cache=new Map();
for(const filename of process.argv.slice(2)){
  const bytes=readFileSync(filename);
  if(bytes.length!==headerSize+3*bytesPerChunk||bytes.toString('ascii',0,4)!=='GRN1')
    throw Error('Invalid three-phase reference chunk: '+filename);
  const seed=bytes.readBigInt64BE(4),cx=bytes.readInt32BE(12),cz=bytes.readInt32BE(16);
  let gen=cache.get(seed);
  if(!gen){gen=new NetherDensity(seed);cache.set(seed,gen);}
  const base=gen.base(cx,cz);
  const compared=[['density',base],['surface',gen.surface(cx,cz,base.slice())]];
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
