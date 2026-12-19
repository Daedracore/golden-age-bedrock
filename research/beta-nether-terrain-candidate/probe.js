// Appended to a disposable copy of the behavior pack by run.py.
import { BetaNetherGenerator } from '../beta-nether/nether-generator.js';
import { NETHER_BLOCK, netherBlockIndex } from '../beta-nether/nether-chunk.js';
import { NETHER_WRITE_PHASES, planNetherChunk } from '../beta-nether/nether-write-plan.js';
import { NetherChunkPhaseWriter } from '../beta-nether/nether-writer.js';
import { createBedrockNetherSink } from '../beta-nether/nether-bedrock-sink.js';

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
      grant.createTickingArea(TEST_TICKET,{dimension,from:{x:-48,y:0,z:0},to:{x:-1,y:127,z:47}}),
      new Promise((_,reject)=>{timer=system.runTimeout(()=>reject(Error('Nether writer area unavailable')),400);}),
    ]);
    if(dimension.getBlock({x:-17,y:127,z:17})?.typeId!=='minecraft:air')throw Error('Expected an ungenerated area');
    const chunks=[],plans=[],writes={};
    let yields=0, slices=0;
    for(let cx=-3;cx<=-1;cx++)for(let cz=0;cz<=2;cz++){
      const job=gen.generateSteps(cx,cz);
      let step=job.next();
      for(;!step.done;step=job.next())if(++yields%24===0)await wait();
      chunks.push(step.value);
      plans.push(planNetherChunk(step.value));
    }

    // The owner schedules one chunk job at a time, with a region-wide barrier.
    for(const phase of NETHER_WRITE_PHASES){
      writes[phase]=0;
      for(const plan of plans){
        const job=new NetherChunkPhaseWriter(plan,phase,sink);
        for(;;){
          const result=job.advance();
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
