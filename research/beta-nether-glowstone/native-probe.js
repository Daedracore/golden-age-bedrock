// Appended to a disposable copy of the behavior pack by run.py.
import { BetaNetherGenerator } from '../beta-nether/nether-generator.js';
import { NETHER_BLOCK, netherBlockIndex } from '../beta-nether/nether-chunk.js';
import { NETHER_WRITE_PHASES, planNetherChunk } from '../beta-nether/nether-write-plan.js';
import { NetherChunkPhaseWriter } from '../beta-nether/nether-writer.js';
import { createBedrockNetherSink } from '../beta-nether/nether-bedrock-sink.js';

import { planOwnedGlowstone } from './owned-glowstone.js';
import { decorateFreshOwner } from './native-owner.js';

const TEST_DIMENSION = 'goldenrock:nether_writer_probe';
const TEST_TICKET = 'grprobe:candidate_nether';
const PROBE_PALETTE = {
  [NETHER_BLOCK.BEDROCK]:'minecraft:bedrock', [NETHER_BLOCK.NETHERRACK]:'minecraft:netherrack',
  [NETHER_BLOCK.GRAVEL]:'minecraft:gravel', [NETHER_BLOCK.SOUL_SAND]:'minecraft:soul_sand',
  [NETHER_BLOCK.STILL_LAVA]:'minecraft:lava',
};

async function runNativeNetherWriter(){
  const dimension=world.getDimension(TEST_DIMENSION), grant=world.tickingAreaManager;
  const seed=BigInt(worldSeed()), gen=new BetaNetherGenerator(seed), sink=createBedrockNetherSink(dimension);
  if(seed!==1024n)throw Error('Fixture seed mismatch '+seed);
  const started=system.currentTick;
  let timer;
  try{
    await Promise.race([
      grant.createTickingArea(TEST_TICKET,{dimension,from:{x:-16,y:0,z:-16},to:{x:31,y:127,z:31}}),
      new Promise((_,reject)=>{timer=system.runTimeout(()=>reject(Error('Nether writer area unavailable')),400);}),
    ]);
    if(dimension.getBlock({x:-1,y:127,z:1})?.typeId!=='minecraft:air')throw Error('Expected an ungenerated area');
    const chunks=[],plans=[],writes={};
    let yields=0, slices=0;
    for(let cx=-1;cx<=1;cx++)for(let cz=-1;cz<=1;cz++){
      const job=gen.generateSteps(cx,cz);
      let step=job.next();
      for(;!step.done;step=job.next())if(++yields%24===0)await wait();
      chunks.push(step.value);
      plans.push(planNetherChunk(step.value));
    }

    let baseMaxMs=0;
    // The owner schedules one chunk job at a time, with a region-wide barrier.
    for(const phase of NETHER_WRITE_PHASES){
      writes[phase]=0;
      for(const plan of plans){
        const job=new NetherChunkPhaseWriter(plan,phase,sink);
        for(;;){
          const start=Date.now();
          const result=job.advance();
          baseMaxMs=Math.max(baseMaxMs,Date.now()-start);
          if(result.state==='unwritable')throw Error('Fixture lost its native area during '+phase);
          writes[phase]+=result.written;
          if(result.state==='complete')break;
          slices++;await wait();
        }
      }
    }

    const sampled={floor:0,roof:0,netherrack:0,lava:0,air:0,compared:0,gravelFell:0};
    for(const {cx,cz,blocks} of chunks){
      for(const [x,z] of [[0,0],[3,6],[8,8],[12,3],[15,15]])for(let y=0;y<128;y++){
        const expected=blocks[netherBlockIndex(x,y,z)];
        const placed=dimension.getBlock({x:cx*16+x,y,z:cz*16+z})?.typeId;
        if(expected===NETHER_BLOCK.AIR){
          if(placed==='minecraft:air')sampled.air++;
          continue; // Native fluid and gravity may enter empty cells.
        }
        if(placed!==PROBE_PALETTE[expected]){
          const movedGravel=expected===NETHER_BLOCK.GRAVEL&&['minecraft:air','minecraft:lava','minecraft:flowing_lava'].includes(placed);
          if(movedGravel){
            let bottom=y;
            while(bottom>0&&blocks[netherBlockIndex(x,bottom-1,z)]===NETHER_BLOCK.GRAVEL)bottom--;
            const support=blocks[netherBlockIndex(x,bottom-1,z)];
            if(support===NETHER_BLOCK.AIR||support===NETHER_BLOCK.STILL_LAVA){sampled.gravelFell++;continue;}
          }
          throw Error('Native candidate differs '+JSON.stringify({cx,cz,x,y,z,expected,placed}));
        }
        sampled.compared++;
        if(expected===NETHER_BLOCK.BEDROCK&&y===0)sampled.floor++;
        if(expected===NETHER_BLOCK.BEDROCK&&y===127)sampled.roof++;
        if(expected===NETHER_BLOCK.NETHERRACK)sampled.netherrack++;
        if(expected===NETHER_BLOCK.STILL_LAVA)sampled.lava++;
      }
      await wait();
    }
    if(sampled.floor!==45||sampled.roof!==45||!sampled.lava||!sampled.netherrack||!sampled.air)throw Error('Native evidence incomplete');
    const baseTicks=system.currentTick-started;
    const stageStart=system.currentTick;
    // Fixed 25-chunk raw cache only; raw neighbors never take native tickets.
    const cache=new Map(chunks.map(chunk=>[chunk.cx+','+chunk.cz,chunk]));
    let generationSlices=0, haloMs=0, genMaxMs=0;
    for(let cx=-2;cx<=2;cx++)for(let cz=-2;cz<=2;cz++){
      if(cache.has(cx+','+cz))continue;
      const job=gen.generateSteps(cx,cz);
      let step;
      do{
        const start=Date.now();
        for(let i=0;i<8;i++){step=job.next();if(step.done)break;}
        const ms=Date.now()-start;haloMs+=ms;genMaxMs=Math.max(genMaxMs,ms);
        if(!step.done){++generationSlices;await wait();}
      }while(!step.done);
      cache.set(cx+','+cz,step.value);
    }
    if(cache.size!==25)throw Error('Unexpected raw halo cache size');
    const raw=[...cache.values()];
    const owners=chunks.map(({cx,cz})=>({cx,cz}));
    const key=t=>'grproof:glowstone_' + t.cx + '_' + t.cz;
    const state={
      read:t=>world.getDynamicProperty(key(t)),
      start:t=>world.setDynamicProperty(key(t),'started'),
      complete:t=>world.setDynamicProperty(key(t),'complete'),
    };
    const native={placeOnlyAir(p){
      const block=dimension.getBlock(p);
      if(!block)throw Error('Owner unexpectedly unloaded');
      if(block.typeId!=='minecraft:air')return false;
      block.setType('minecraft:glowstone');
      if(block.typeId!=='minecraft:glowstone')throw Error('Native glowstone readback failed');
      return true;
    }};
    const drafts=owners.map(t=>({target:t,points:planOwnedGlowstone(seed,raw,t)}));
    const eligible=drafts.filter(d=>d.points.some(p=>dimension.getBlock(p)?.typeId==='minecraft:air'));
    if(eligible.length<3)throw Error('Need three nonempty owner classes '+eligible.length);
    const [old, interrupted, sentinelOwner]=eligible;
    state.complete(old.target);
    state.start(interrupted.target);
    const sentinel=sentinelOwner.points.find(p=>dimension.getBlock(p)?.typeId==='minecraft:air');
    dimension.getBlock(sentinel).setType('minecraft:polished_andesite');
    const watched=[];
    const faces=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    for(const {target,points} of drafts){
      if(target===old.target||target===interrupted.target)continue;
      for(const p of points)for(const [dx,dy,dz] of faces){
        const q={x:p.x+dx,y:p.y+dy,z:p.z+dz};
        if(!dimension.isChunkLoaded(q))continue;
        const b=dimension.getBlock(q);
        if(b?.typeId==='minecraft:air'&&b.getLightLevel()===0)watched.push(q);
      }
    }
    const totals={placed:0,blocked:0,skipped:0,slices:0,planningMs:0,maxMs:0};
    for(const target of owners){
      await wait();
      const stats=await decorateFreshOwner({fresh:true,target,seed,context:()=>raw,state,native,wait});
      totals.placed+=stats.placed.length;totals.blocked+=stats.blocked.length;
      totals.skipped+=Number(stats.skipped);totals.slices+=stats.slices;
      totals.planningMs+=stats.planningMs;totals.maxMs=Math.max(totals.maxMs,stats.maxMs);
      for(const p of stats.placed)if(dimension.getBlock(p)?.typeId!=='minecraft:glowstone')throw Error('Block changed after write');
      const replay=await decorateFreshOwner({fresh:true,target,seed,context:()=>{throw Error('Replay touched context');},state,native,wait});
      if(!replay.skipped)throw Error('Unexpected redecoration');
    }
    const unknownExisting=await decorateFreshOwner({fresh:false,target:{cx:20,cz:20},seed,context:()=>{throw Error('Old owner touched context');},state,native,wait});
    if(!unknownExisting.skipped||totals.skipped!==2||totals.placed<5||totals.blocked<1)throw Error('Owner evidence incomplete '+JSON.stringify(totals));
    for(const d of [old,interrupted])for(const p of d.points){
      if(dimension.getBlock(p)?.typeId==='minecraft:glowstone')throw Error('Skipped owner received a cross-boundary write');
    }
    if(dimension.getBlock(sentinel)?.typeId!=='minecraft:polished_andesite')throw Error('Existing non-air block was overwritten');
    const decorationTicks=system.currentTick-stageStart;
    for(let i=0;i<25;i++)await wait();
    let airLit=0, maxLight=0;
    for(const p of watched){
      const b=dimension.getBlock(p);
      if(b.typeId!=='minecraft:air')continue;
      const light=b.getLightLevel();
      const sky=dimension.getSkyLightLevel(p);
      if(sky===0&&light>0){++airLit;maxLight=Math.max(maxLight,light);}
    }
    if(!airLit||maxLight<10)throw Error('No unambiguous native emission '+JSON.stringify({watched:watched.length,airLit,maxLight,totals}));
    log('NATIVE GLOWSTONE PASS '+JSON.stringify({baseTicks,baseMaxMs,decorationTicks,haloMs,genMaxMs,generationSlices,rawChunks:cache.size,watched:watched.length,airLit,maxLight,totals,replaySkipped:owners.length}));
    log('CANDIDATE NETHER WRITER PASS '+JSON.stringify({seed:String(seed),chunks:chunks.length,writes,slices,sampled,ticks:system.currentTick-started}));
  }finally{
    if(timer!==undefined)system.clearRun(timer);
    if(grant.hasTickingArea(TEST_TICKET))grant.removeTickingArea(TEST_TICKET);
  }
}

system.afterEvents.scriptEventReceive.subscribe(e=>{
  if(e.id!=='grprobe:nether_candidate_write'||e.sourceEntity)return;
  void runNativeNetherWriter().catch(error=>log('ERROR NETHER CANDIDATE '+error+' '+error.stack));
});
