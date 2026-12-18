import {BlockPermutation,BlockVolume,StructureSaveMode,system,world} from '@minecraft/server';
import {palette,chunks} from './fixture.js';
import {coalesce,decodeRuns,index} from './volumes.js';

const wait = () => new Promise(resolve => system.runTimeout(resolve,1));
const log = (m) => console.warn('[Goldenrock writer] '+m);
const key='goldenrock:beta_test', area='goldenrock_writer_bench';
const safe = new Set(['minecraft:stone','minecraft:bedrock','minecraft:coal_ore','minecraft:iron_ore']);
let busy=false;
const point=(ox,oz,x,y,z)=>({x:ox+x,y,z:oz+z});

async function benchmark(dim,mode,offset) {
  try { dim.runCommand('tickingarea remove '+area); } catch {}
  dim.runCommand(`tickingarea add ${offset-16} 64 -16 ${offset+31} 64 31 ${area} true`);
  try {
    function ready() {
      return chunks.every(([cx,cz])=>{
        try { return !!dim.getBlock(point(offset+cx*16,cz*16,8,64,8)); } catch {return false;}
      });
    }
    for(let i=0;i<100&&!ready();i++) await wait();
    if(!ready()) throw Error('Chunks not loaded');
    const samples=[];
    const perms=palette.map(id=>BlockPermutation.resolve(id));
    const data=chunks.map(([cx,cz,r])=>{
      const blocks=decodeRuns(r), ox=offset+cx*16, oz=cz*16;
      for (let x=1;x<16;x+=3) for(let y=0;y<128;y+=5) for(let z=1;z<16;z+=3) {
        const id=palette[blocks[index(x,y,z)]];
        if(safe.has(id)) samples.push([point(ox,oz,x,y,z),id]);
      }
      return {blocks,ox,oz};
    });
    const start=system.currentTick;
    const slices=[];
    let bulk=0, individual=0, slice=Date.now();
    function budgetExceeded(){ return Date.now()-slice>=4; }
    async function pause(){
      slices.push(Date.now()-slice);
      await wait(); slice=Date.now();
    }
    for(const {blocks,ox,oz} of data){
      if(mode==='volumes'||mode==='hybrid'){
        for(const {id,x,y,z,x1,y1,z1} of coalesce(blocks)){
          const from=point(ox,oz,x,y,z);
          if(mode==='hybrid'&&x===x1&&y===y1&&z===z1) {
            dim.setBlockPermutation(from,perms[id]); individual++;
          } else {
            dim.fillBlocks(new BlockVolume(from,point(ox,oz,x1,y1,z1)),perms[id]); bulk++;
          }
          if(budgetExceeded()) await pause();
        }
      } else {
        const m=world.structureManager;
        const s=m.createEmpty('goldenrock:benchmark_temporary',{x:16,y:128,z:16},StructureSaveMode.Memory);
        try {
          for(let x=0;x<16;x++) for(let y=0;y<128;y++) for(let z=0;z<16;z++){
            const id=blocks[index(x,y,z)];
            if(!id) continue;
            s.setBlockPermutation({x,y,z},perms[id]); individual++;
            if((individual%64)===0&&budgetExceeded()) await pause();
          }
          if(budgetExceeded()) await pause();
          m.place(s,dim,{x:ox,y:0,z:oz}); bulk++;
        } finally {m.delete(s);}
      }
      await pause();
    }
    const ticks=system.currentTick-start;
    for(let i=0;i<20;i++) await wait();
    let wrong=0;
    for(const [loc,id] of samples) if(dim.getBlock(loc)?.typeId!==id) wrong++;
    if(wrong) throw Error(`${mode}: ${wrong}/${samples.length} dry-block samples mismatched`);
    log(JSON.stringify({mode,chunks:data.length,ticks,apiFillOrPlace:bulk,apiSingleBlockSet:individual,
      cumulativeSliceMs:slices.reduce((a,b)=>a+b,0),maxSliceMs:Math.max(...slices),dryChecks:samples.length}));
  } finally {try {dim.runCommand('tickingarea remove '+area);} catch {}}
}
system.afterEvents.scriptEventReceive.subscribe(e=>{
  if(e.id!=='grwriter:run'||e.sourceEntity||busy) return;
  system.run(async()=>{
    busy=true;
    try {
      const dim=world.getDimension(key);
      if (!['volumes','structures','hybrid'].includes(e.message)) throw Error('Choose volumes, structures, or hybrid');
      await benchmark(dim,e.message,0);
      log('COMPLETE');
    } catch(e){log('FAILED '+e+' '+e.stack);}
    finally {busy=false;}
  });
});
system.run(()=>log('LOADED'));
