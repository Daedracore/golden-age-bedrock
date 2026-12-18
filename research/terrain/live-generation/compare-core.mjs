import {BetaCaves} from './core/caves.ts';
import {readFileSync} from 'node:fs';
import {loadStages} from './stages.mjs';
import {BetaTerrain} from './core/terrain.ts';
const stage=process.argv[2];
if(!['density','surface','carved'].includes(stage)||process.argv.length<4) throw Error('usage: node compare-core.mjs density|surface|carved capture.bin ...');
for(const p of process.argv.slice(3)){
  const {records,seed}=loadStages(readFileSync(p));
  const terrain=new BetaTerrain(seed), caves=new BetaCaves(seed), start=performance.now();
  let count=0, first;
  const perChunk=[];
  for(const {x,z,[stage]:expected} of records.values()){
    const found=stage==='density'?terrain.base(x,z):terrain.surface(x,z);
    if(stage==='carved') caves.carve(x,z,found);
    let n=0;
    for(let i=0;i<32768;i++){
      if(found[i]===expected[i])continue;
      n++;
      first??={chunk:[x,z],pos:[i>>11,i&127,(i>>7)&15],want:expected[i],got:found[i]};
    }
    if(n)perChunk.push([x,z,n]);
    count+=n;
  }
  console.log(JSON.stringify({seed:seed.toString(),stage,blocks:records.size*32768,mismatches:count,first,perChunk,elapsedMs:Math.round(performance.now()-start)}));
  if(count)process.exitCode=1;
}
