import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const stages=['density','surface','carved'];
export const stageIndex=(x,y,z)=>(x*16+z)*128+y;
export function loadStages(bytes) {
  if(bytes.length<16 || bytes.subarray(0,4).toString()!=='GRS1') throw new Error('Invalid capture header');
  const seed=bytes.readBigInt64BE(4);
  const n=bytes.readUInt32BE(12), records=new Map();
  if(bytes.length!==16+n*(8+3*32768)) throw new Error('Invalid capture length');
  let offset=16;
  for(let i=0;i<n;i++){
    const x=bytes.readInt32BE(offset), z=bytes.readInt32BE(offset+4);
    offset+=8;
    const key=`${x},${z}`;
    if(records.has(key)) throw new Error('Repeated coordinates '+key);
    const sample={x,z};
    for(const stage of stages) {
      sample[stage]=bytes.subarray(offset,offset+32768);
      offset+=32768;
    }
    records.set(key,sample);
  }
  return {seed,records};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const a=loadStages(readFileSync(process.argv[2])), b=loadStages(readFileSync(process.argv[3]));
  if(a.seed!==b.seed||a.records.size!==b.records.size) throw new Error('Capture inputs differ');
  const mismatches={density:0,surface:0,carved:0};
  for(const [key,ar] of a.records) {
    const br=b.records.get(key);
    if(!br) throw new Error('Missing coordinates '+key);
    for(const stage of stages) for(let i=0;i<32768;i++) if(ar[stage][i]!==br[stage][i]) mismatches[stage]++;
  }
  console.log(JSON.stringify({seed:a.seed.toString(),chunks:a.records.size,perStageBlocks:a.records.size*32768,mismatches}));
  if(Object.values(mismatches).some(n=>n!==0)) process.exitCode=1;
}
