import {BlockPermutation,BlockVolume,ListBlockVolume,system,world} from '@minecraft/server';
import {BetaTerrain,blockIndex} from './terrain.js';
import {BetaCaves} from './caves.js';
import {coalesce} from './volumes.js';
import {hybridPlan} from './placement-plans.js';

const wait=()=>new Promise(r=>system.runTimeout(r,1));
const log=m=>console.warn('[Goldenrock perf] '+m);
const names={1:'stone',2:'grass_block',3:'dirt',7:'bedrock',9:'water',10:'lava',12:'sand',13:'gravel',24:'sandstone',79:'ice'};
let busy=false;
function input(t,c,cx,cz,profile){
  let timestamp=Date.now();
  const climate=t.climate(cx,cz), base=t.base(cx,cz,climate);
  profile.baseMs+=Date.now()-timestamp;timestamp=Date.now();
  t.surface(cx,cz,climate,base);
  profile.surfaceMs+=Date.now()-timestamp;timestamp=Date.now();
  const beta=c.carve(cx,cz,base), data=new Uint8Array(32768);
  profile.cavesMs+=Date.now()-timestamp;
  for(let x=0;x<16;x++)for(let z=0;z<16;z++)for(let y=0;y<128;y++)
    data[(x*128+y)*16+z]=beta[blockIndex(x,y,z)];
  return {beta,data};
}
async function trial(mode,seed) {
  if(!['volumes','hybrid'].includes(mode))throw Error('Choose volumes or hybrid');
  const d=world.getDimension('goldenrock:beta_live');
  const t=new BetaTerrain(seed), c=new BetaCaves(seed);
  const target=Array.from({length:9},(_,i)=>[Math.floor(i/3)-1,i%3-1]);
  const ready=()=>target.every(([x,z])=>d.isChunkLoaded({x:x*16+8,y:64,z:z*16+8}));
  const permutations=new Map(Object.entries(names).map(([id,name])=>[Number(id),BlockPermutation.resolve('minecraft:'+name)]));
  d.runCommand('tickingarea add -16 64 -16 31 64 31 gr_performance true');
  try {
    for(let i=0;!ready()&&i<200;i++)await wait();
    if(!ready())throw Error('chunks did not load');
    let calls=0, sums=0, peak=0, genMs=0, slice=Date.now();
    let start=system.currentTick, total=0;
    const stored=[],prof={baseMs:0,surfaceMs:0,cavesMs:0};
    const pause=async()=>{const delta=Date.now()-slice;sums+=delta;peak=Math.max(peak,delta);await wait();slice=Date.now();};
    for(const [cx,cz] of target){
      const callStart=Date.now(), {beta,data}=input(t,c,cx,cz,prof);
      genMs+=Date.now()-callStart;
      stored.push([cx,cz,beta]);
      const point=({x,y,z})=>({x:x+cx*16,y,z:z+cz*16});
      let box=mode==='hybrid'?hybridPlan(data):coalesce(data);
      if(Date.now()-slice>=6)await pause();
      for(const op of box){
        const volume=op.positions?new ListBlockVolume(op.positions.map(point)):
          new BlockVolume(point(op),point({x:op.x1,y:op.y1,z:op.z1}));
        d.fillBlocks(volume,permutations.get(op.id));calls++;
        if(Date.now()-slice>=6)await pause();
      }
      await pause();
    }
    const ticks=system.currentTick-start;
    for(let q=0;q<20;q++)await wait();
    let mismatches=0;
    for(const [cx,cz,beta] of stored)for(let x=1;x<16;x+=3)for(let z=1;z<16;z+=3)for(let y=0;y<128;y+=3){
      const expect=beta[blockIndex(x,y,z)];
      if(![1,2,3,7,24].includes(expect))continue;
      const type=d.getBlock({x:x+cx*16,y,z:z+cz*16})?.typeId;
      total++;
      if(type!=='minecraft:'+names[expect])mismatches++;
    }
    if(mismatches>0)throw Error('Mismatches '+mismatches+'/'+total);
    log('PASS '+JSON.stringify({mode,seed:String(seed),ticks,calls,sums,peak,genMs,...prof,checked:total}));
  }finally{d.runCommand('tickingarea remove gr_performance');}
}
system.afterEvents.scriptEventReceive.subscribe(e=>{
  if(e.id!=='grperf:run'||e.sourceEntity||busy)return;
  system.run(async()=>{
    busy=true;
    try{const [mode,seed]=e.message.trim().split(/\s+/);await trial(mode,BigInt(seed));}
    catch(err){log('ERROR '+err+' '+err.stack);}
    finally{busy=false;}
  });
});
system.run(()=>log('LOADED'));
