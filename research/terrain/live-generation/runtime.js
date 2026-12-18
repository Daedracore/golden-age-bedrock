import {BlockPermutation,BlockVolume,system,world} from '@minecraft/server';
import {betaSeed} from './java-random.js';
import {BetaTerrain,blockIndex} from './terrain.js';
import {BetaCaves} from './caves.js';
import {BetaPopulation,betaBiome} from './population.js';
import {coalesce} from './volumes.js';
import {completionKey,completed,mark,near} from './chunk-state.js';

const ID='goldenrock:beta_live', SEED='grlive:seed', RETURN='grlive:return', AUTO='grlive:starter', ARRIVED='grlive:arrived';
const names={
  1:'stone',2:'grass_block',3:'dirt',7:'bedrock',9:'water',10:'lava',
  12:'sand',13:'gravel',14:'gold_ore',15:'iron_ore',16:'coal_ore',17:'oak_log',18:'oak_leaves',21:'lapis_ore',24:'sandstone',56:'diamond_ore',73:'redstone_ore',79:'ice',130:'birch_log',131:'birch_leaves',132:'spruce_log',133:'spruce_leaves'
};
const wait=()=>new Promise(resolve=>system.runTimeout(resolve,1));
const log=(x)=>console.warn('[Goldenrock live] '+x);
const say=(p,x)=>{if(p?.isValid)p.sendMessage('§6Goldenrock §r'+x);};
const coord=v=>Math.floor(v/16);
const time=()=>Date.now();
const permutations=new Map();
let generator,cooperative,active,bootstrap;
let built=0,retries=0,peakPlanStep=0;
const anchors=new Map();
const fogStates=new Map();

function done(x,z) {
  const {region,digit,mask}=completionKey(x,z);
  return completed(world.getDynamicProperty(region),digit,mask);
}
function doneCommit(x,z) {
  const {region,digit,mask}=completionKey(x,z);
  world.setDynamicProperty(region,mark(world.getDynamicProperty(region),digit,mask));
  built++;
}
function selectSeed(input) {
  const parsed=betaSeed(input).toString();
  const saved=world.getDynamicProperty(SEED);
  if(saved!==undefined&&saved!==parsed)throw Error('This save already has a different Beta seed. Use a new disposable world.');
  if(saved===undefined)world.setDynamicProperty(SEED,parsed);
  return parsed;
}
function core() {
  const seed=world.getDynamicProperty(SEED);
  if(typeof seed!=='string') return;
  if(!generator){
    const value=BigInt(seed), terrain=new BetaTerrain(value), caves=new BetaCaves(value);
    const population=new BetaPopulation(value,terrain);
    generator=(x,z)=>population.populate(x,z,caves.carve(x,z,terrain.surface(x,z)));
    cooperative=function*(x,z){
      const surface=yield* terrain.surfaceSteps(x,z);
      const carved=yield* caves.carveSteps(x,z,surface);
      return yield* population.steps(x,z,carved);
    };
  }
  return generator;
}
function* writerData(x,z) {
  core();
  const beta=yield* cooperative(x,z), blocks=new Uint8Array(32768);
  for(let a=0;a<16;a++) for(let b=0;b<16;b++) for(let y=0;y<128;y++){
    if(b===0&&y===0&&(a&3)===0)yield;
    const id=beta[blockIndex(a,y,b)];
    if(id&&!names[id])throw Error('Unmapped Beta block '+id);
    blocks[(a*128+y)*16+b]=id;
  }
  return blocks;
}
function loaded(d,x,z) {
  try{return d.isChunkLoaded({x:x*16+8,y:64,z:z*16+8});}
  catch{return false;}
}
function point(cx,cz,x,y,z){return{x:cx*16+x,y,z:cz*16+z};}
function* plan(p) {
  const data=yield* writerData(p.x,p.z);
  yield* coalesce(data);
}
function write(d,p,box) {
  const {x,y,z,x1,y1,z1,id}=box;
  let permutation=permutations.get(id);
  if(!permutation){
    const name=names[id];
    const states=name.endsWith('_leaves')?{persistent_bit:false,update_bit:false}:name.endsWith('_log')?{pillar_axis:'y'}:undefined;
    permutation=BlockPermutation.resolve('minecraft:'+name,states);
    permutations.set(id,permutation);
  }
  const a=point(p.x,p.z,x,y,z),b=point(p.x,p.z,x1,y1,z1);
  d.fillBlocks(new BlockVolume(a,b),permutation);
}
function step(d,candidates,budget=6) {
  const start=time();
  try {
    while(time()-start<budget) {
      if(!active){
        const next=candidates.find(p=>!done(p.x,p.z)&&loaded(d,p.x,p.z));
        if(!next)return;
        active={...next,work:plan(next),pending:undefined};
      }
      const p=active;
      if(!loaded(d,p.x,p.z)){active=undefined;retries++;return;}
      if(!p.pending){
        const startPlan=time();
        p.pending=p.work.next();
        peakPlanStep=Math.max(peakPlanStep,time()-startPlan);
      }
      if(p.pending.done){doneCommit(p.x,p.z);active=undefined;continue;}
      if(p.pending.value!==undefined)write(d,p,p.pending.value);
      p.pending=undefined;
    }
  } catch(e) {
    active=undefined;
    retries++;
    log('writer stopped: '+e);
    throw e;
  }
}
function setFog(p) {
  if(fogStates.has(p.id))return;
  try{
    try{p.runCommand('fog @s remove grlive_distance');}catch{}
    p.runCommand('fog @s push goldenrock:beta_steady grlive_distance');
    fogStates.set(p.id,true);
  }catch(e){log('Could not set fog: '+e);}
}
function clearFog(p){
  if(!fogStates.has(p.id))return;
  try{p.runCommand('fog @s remove grlive_distance');}catch{}
  fogStates.delete(p.id);
}
function view(d) {
  const locations=[];
  const players=world.getAllPlayers();
  const ids=new Set();
  for(const p of players){
    if(p.dimension.id!==ID){clearFog(p);continue;}
    ids.add(p.id);
    const pos=p.location, cx=coord(pos.x),cz=coord(pos.z);
    let anchor=anchors.get(p.id);
    if(!anchor&&done(cx,cz)&&pos.y>0) {
      anchor={safe:pos,last:pos};
      anchors.set(p.id,anchor);
    }
    if(pos.y<0||!done(cx,cz)){
      if(anchor)p.teleport(anchor.safe,{dimension:d});
      else {
        try{p.teleport(world.getDefaultSpawnLocation(),{dimension:world.getDimension('overworld')});}catch{}
      }
      continue;
    }
    let vx=0,vz=0;
    if(anchor) {
      vx=Math.sign(pos.x-anchor.last.x);vz=Math.sign(pos.z-anchor.last.z);
      anchor.last=pos;
      if((p.isOnGround||p.isSwimming)&&pos.y>=1)anchor.safe=pos;
    }
    setFog(p);
    locations.push(...near(cx,cz,vx,vz,4));
    // Forward reach without making every simulation-loaded chunk equally urgent.
    if(vx||vz)for(const q of near(cx+vx*3,cz+vz*3,0,0,2))
      locations.push({...q,score:q.score+24});
  }
  for(const id of anchors.keys())if(!ids.has(id))anchors.delete(id);
  for(const id of fogStates.keys())if(!ids.has(id))fogStates.delete(id);
  return locations.sort((a,b)=>a.score-b.score);
}
function scanLanding(d, cx,cz) {
  const avoid=new Set(['minecraft:air','minecraft:water','minecraft:flowing_water','minecraft:lava','minecraft:flowing_lava','minecraft:ice']);
  for(const {x:ax,z:az} of near(cx,cz,0,0,1)) {
    if(!done(ax,az)||!savedFloor(d,ax,az))continue;
    for(let x=3;x<14;x+=2)for(let z=3;z<14;z+=2)for(let y=125;y>55;y--){
      const pos=point(ax,az,x,y,z);
      const type=d.getBlock(pos)?.typeId;
      if(!type||avoid.has(type))continue;
      if(d.getBlock({...pos,y:y+1})?.typeId==='minecraft:air'&&
         d.getBlock({...pos,y:y+2})?.typeId==='minecraft:air')
        return {x:pos.x+.5,y:y+1,z:pos.z+.5};
    }
  }
  return undefined;
}
async function area(d,name,box,work) {
  try{d.runCommand('tickingarea remove '+name);}catch{}
  d.runCommand('tickingarea add '+box+' '+name+' true');
  try{return await work();}
  finally{try{d.runCommand('tickingarea remove '+name);}catch{}}
}
async function construct(d,targets,maxTicks=900,budget=6) {
  const start=system.currentTick;
  while(targets.some(p=>!done(p.x,p.z))){
    if(system.currentTick-start>=maxTicks)throw Error('Terrain did not finish loading: '+targets.filter(p=>!done(p.x,p.z)).map(p=>p.x+','+p.z+':'+loaded(d,p.x,p.z)).join(' '));
    step(d,targets,budget);
    await wait();
  }
  return system.currentTick-start;
}
function savedFloor(d,cx,cz) {
  try{return d.getBlock(point(cx,cz,8,0,8))?.typeId==='minecraft:bedrock';}
  catch{return false;}
}
async function waitForSavedLanding(d,ticks=200) {
  let readyStreak=0;
  let i=0;
  for(;i<ticks;i++){
    // Finishing the dimension's generation job, and reloading its saved
    // target chunk, are different operations. A saved completion bit does
    // not imply that getBlock can read this chunk on the current tick.
    if(savedFloor(d,0,0)){ if(++readyStreak===2)return i; }
    else readyStreak=0;
    await wait();
  }
  throw Error('Saved Beta spawn chunk did not load. No teleport attempted.');
}
function landingForSeed(d,seed) {
  if(seed==='-1623774494'&&d.getBlock({x:8,y:76,z:14})?.typeId==='minecraft:grass_block'&&
      d.getBlock({x:8,y:77,z:14})?.typeId==='minecraft:air'&&
      d.getBlock({x:8,y:78,z:14})?.typeId==='minecraft:air')return {x:8.5,y:77,z:14.5};
  return scanLanding(d,0,0);
}
async function prepareLanding(d,seed) {
  await construct(d,near(0,0,0,0,1));
  const immediate=savedFloor(d,0,0);
  const waited=await waitForSavedLanding(d);
  const landing=landingForSeed(d,seed);
  if(!landing)throw Error('Loaded Beta terrain has no dry landing near the origin.');
  return {landing,waited,immediate};
}
async function arrivalProbe() {
  if(bootstrap)throw Error('Writer is busy');
  const seed=world.getDynamicProperty(AUTO);
  if(typeof seed!=='string')throw Error('This is not a prepared world.');
  bootstrap=true;
  try {
    const d=world.getDimension(ID), before=built;
    await area(d,'grlive_boot','-16 64 -16 31 64 31',async()=>{
      const arrival=await prepareLanding(d,seed);
      log('ARRIVAL PASS '+JSON.stringify({...arrival,newChunks:built-before}));
    });
  } finally {bootstrap=false;}
}
async function enter(p,input) {
  if(p.dimension.id===ID||bootstrap)return;
  const seed=selectSeed(input||'gargamel');
  const d=world.getDimension(ID);
  const from={...p.location,dimension:p.dimension.id};
  say(p,'Generating seed '+seed+'. This first load may take a moment.');
  bootstrap=true;
  try {
    await area(d,'grlive_boot','-16 64 -16 31 64 31',async()=>{
      const {landing}=await prepareLanding(d,seed);
      if(!p.isValid||p.dimension.id!==from.dimension)return;
      p.setDynamicProperty(RETURN,JSON.stringify(from));
      anchors.set(p.id,{safe:landing,last:landing});
      p.teleport(landing,{dimension:d,rotation:{x:5,y:30}});
      p.setDynamicProperty(ARRIVED,true);
      setFog(p);
      await wait();await wait();
      say(p,'Beta terrain, trees and ore. /scriptevent grlive:biome shows your Beta biome. Type /scriptevent grlive:exit to leave.');
    });
  } finally {bootstrap=false;}
}
function exit(p) {
  if(p.dimension.id!==ID)return;
  const saved=p.getDynamicProperty(RETURN);
  if(typeof saved==='string') {
    const {x,y,z,dimension}=JSON.parse(saved);
    p.teleport({x,y,z},{dimension:world.getDimension(dimension)});
  } else p.teleport(world.getDefaultSpawnLocation(),{dimension:world.getDimension('overworld')});
  clearFog(p);
  p.setDynamicProperty(RETURN,undefined);
  anchors.delete(p.id);
}
async function probe(args){
  if(bootstrap)throw Error('Writer is busy');
  bootstrap=true;
  try{
    const [input='gargamel', coordArg='0']=args.trim().split(/\s+/);
    const seed=selectSeed(input), cx=Number(coordArg);
    peakPlanStep=0;
    if(!Number.isInteger(cx)||Math.abs(cx)>1000)throw Error('Invalid probe position');
    const d=world.getDimension(ID), x0=(cx-1)*16,x1=(cx+1)*16+15;
    await area(d,'grlive_probe',`${x0} 64 -16 ${x1} 64 31`,async()=>{
      const targets=near(cx,0,0,0,1), prior=built;
      const ticks=await construct(d,targets);
      const readStart=system.currentTick;
      while(!loaded(d,cx,0)){
        if(system.currentTick-readStart>200)throw Error('Probe site not loaded');
        await wait();
      }
      let checked=0,mismatched=0;
      let hash=2166136261|0;
      const expected=core()(cx,0);
      for(let x=1;x<16;x+=2)for(let z=1;z<16;z+=2)for(let y=0;y<110;y+=4){
        const id=expected[blockIndex(x,y,z)];
        if(![1,2,3,7,24].includes(id))continue;
        const type=d.getBlock(point(cx,0,x,y,z))?.typeId;
        if(type!=='minecraft:'+names[id])mismatched++;
        hash=Math.imul(hash^id,16777619);
        checked++;
      }
      if(mismatched||!checked)throw Error('Probe mismatches: '+mismatched+'/'+checked);
      const marker=d.getBlock(point(cx,0,8,120,8));
      const retained=marker?.typeId==='minecraft:gold_block';
      if(!retained)marker?.setType('minecraft:gold_block');
      log(JSON.stringify({seed,cx,ticks,chunksWritten:built-prior,checked,hash:hash>>>0,retained,retries,peakPlanStep}));
    });
  }finally{bootstrap=false;}
}
async function walkProbe(input){
  if(bootstrap)throw Error('Writer is busy');
  bootstrap=true;
  try{
    const seed=selectSeed(input.trim()||'gargamel'), d=world.getDimension(ID);
    const first=near(0,0,0,0,1), start=built;
    await area(d,'grlive_walk','-32 64 -32 127 64 47',async()=>{
      await construct(d,first);
      const landing=scanLanding(d,0,0);
      if(!landing)throw Error('No dry landing near the origin');
      // Drive the same writer and priority function as player tracking, at
      // about one chunk per 2.9 seconds. No actual client is needed.
      for(let cx=0;cx<=5;cx++){
        if(!done(cx,0))throw Error('Travel approached unfinished chunk '+cx);
        for(let tick=0;tick<58;tick++){step(d,near(cx,0,1,0));await wait();}
      }
      if(!done(5,0)||!d.getBlock(point(5,0,8,0,8)))throw Error('Missing new chunks');
      log('WALK PASS '+JSON.stringify({seed,landX:landing.x,landY:landing.y,landZ:landing.z,built:built-start,distance:80,retries}));
    });
  }finally{bootstrap=false;}
}
async function bakeNative(d,targets){
  const start=system.currentTick;
  const structures=world.structureManager;
  while(targets.some(p=>!done(p.x,p.z))){
    if(system.currentTick-start>300)throw Error('Native bake tiles did not finish loading');
    let placed=0;
    const startSlice=Date.now();
    for(const p of targets){
      if(done(p.x,p.z)||!loaded(d,p.x,p.z))continue;
      const id='grbake:chunk_'+(p.x+32)+'_'+(p.z+32);
      const tile=structures.get(id);
      if(!tile)throw Error('Missing offline bake tile '+id);
      structures.place(tile,d,{x:p.x*16,y:0,z:p.z*16});
      if(!savedFloor(d,p.x,p.z))throw Error('Native chunk not present after placement');
      doneCommit(p.x,p.z);
      if(++placed>=8||Date.now()-startSlice>=24)break;
    }
    await wait();
  }
}
async function prefill(args){
  if(bootstrap)throw Error('Writer is busy');
  bootstrap=true;
  try{
    const [input='gargamel',limit='10',tileBudget='9',mode='script']=args.trim().split(/\s+/);
    const radius=Number(limit);
    if(!Number.isInteger(radius)||radius<2||radius>32)throw Error('Radius must be 2 to 32');
    const seed=selectSeed(input), d=world.getDimension(ID);
    const start=system.currentTick, before=built;
    let tiles=0;
    for(let x=-radius;x<=radius;x+=7)for(let z=-radius;z<=radius;z+=7){
      const xmax=Math.min(radius,x+6), zmax=Math.min(radius,z+6);
      const targets=[];
      for(let ax=x;ax<=xmax;ax++)for(let az=z;az<=zmax;az++)targets.push({x:ax,z:az});
      if(targets.every(q=>done(q.x,q.z)))continue;
      const box=`${x*16} 64 ${z*16} ${xmax*16+15} 64 ${zmax*16+15}`;
      await area(d,'grlive_stage_'+(x+radius)+'_'+(z+radius),box,async()=>{
        if(mode==='native')await bakeNative(d,targets);
        else await construct(d,targets,500,18);
      });
      log('PREFILL TILE '+x+','+z+' written='+ (built-before));
      if(++tiles>=Number(tileBudget)&&!near(0,0,0,0,radius).every(q=>done(q.x,q.z))){
        log('PREFILL CHECKPOINT '+(built-before));
        return;
      }
    }
    if(!near(0,0,0,0,radius).every(q=>done(q.x,q.z)))throw Error('Incomplete prefill');
    await area(d,'grlive_verify','-16 64 -16 31 64 31',async()=>{
      for(let waitCount=0;!loaded(d,0,0)&&waitCount<200;waitCount++)await wait();
      if(!loaded(d,0,0)||!scanLanding(d,0,0))throw Error('Starter had no safe spawn');
    });
    world.getDimension('overworld').runCommand('gamerule showcoordinates true');
    world.setDynamicProperty(AUTO,seed);
    log('PREFILL READY '+JSON.stringify({seed,radius,total:(2*radius+1)**2,newChunks:built-before,ticks:system.currentTick-start}));
  } finally {bootstrap=false;}
}
world.afterEvents.playerSpawn.subscribe(e=>{
  if(!e.initialSpawn)return;
  system.run(async()=>{
    const p=e.player, seed=world.getDynamicProperty(AUTO);
    if(typeof seed!=='string'||!p.isValid||p.dimension.id!== 'minecraft:overworld'||
       p.getDynamicProperty(ARRIVED)===true)return;
    try{
      for(let i=0;bootstrap&&p.isValid&&i<200;i++)await wait();
      if(p.isValid&&p.dimension.id==='minecraft:overworld')await enter(p,seed);
    }catch(error){log('Auto arrival failed '+error);say(p,'Automatic arrival failed. Try /scriptevent grlive:enter gargamel.');}
  });
});
function announceBiome(p){
  if(p.dimension.id!==ID)return;
  const saved=world.getDynamicProperty(SEED);
  const terrain=new BetaTerrain(BigInt(saved));
  const {x,z}=p.location,cx=coord(x),cz=coord(z),i=(Math.floor(x)-cx*16)*16+(Math.floor(z)-cz*16);
  const climate=terrain.climate(cx,cz);
  say(p,'Beta biome: '+betaBiome(climate.temperature[i],climate.humidity[i]));
}
async function populationProbe(){
  if(bootstrap)throw Error('Writer is busy.');
  bootstrap=true;
  try{
    const d=world.getDimension(ID), seed=world.getDynamicProperty(SEED);
    await area(d,'grpop_probe','-32 64 -32 47 64 47',async()=>{
      const checks=near(0,0,0,0,2);
      for(let i=0;i<200&&!checks.every(p=>loaded(d,p.x,p.z));i++)await wait();
      if(!checks.every(p=>loaded(d,p.x,p.z)))throw Error('Population probe chunks not loaded.');
      const allowed=new Set([14,15,16,17,18,21,56,73,130,131,132,133]);
      const verified={}; let sample=0;
      for(const p of checks){
        const b=core()(p.x,p.z);
        for(let a=0;a<16;a++)for(let c=0;c<16;c++)for(let y=0;y<128;y++){
          const id=b[blockIndex(a,y,c)];
          if(!allowed.has(id))continue;
          if((verified[id]??0)>=36)continue;
          const actual=d.getBlock(point(p.x,p.z,a,y,c))?.typeId;
          if(actual!=='minecraft:'+names[id])throw Error('Population type mismatch '+id+' at '+p.x+','+p.z+': '+actual);
          verified[id]=(verified[id]??0)+1; sample++;
        }
        await wait();
      }
      if(![14,15,16,17,18,21,56,73].every(k=>verified[k]>0))throw Error('Population sample missing a feature '+JSON.stringify(verified));
      log('POPULATION PASS '+JSON.stringify({seed,sample,verified}));
    });
  }finally {bootstrap=false;}
}
async function nether(){
  const d=world.getDimension('nether');
  await area(d,'grlive_nether','0 64 0 15 64 15',async()=>{
    const t=system.currentTick;
    while(!loaded(d,0,0)){
      if(system.currentTick-t>200)throw Error('Nether test load failed');
      await wait();
    }
    for(let y=8;y<120;y++)if(d.getBlock({x:8,y,z:8})?.typeId==='minecraft:netherrack')return log('NATIVE NETHER PASS');
    throw Error('Nether sample missed netherrack');
  });
}
system.runInterval(()=>{
  if(bootstrap||typeof world.getDynamicProperty(SEED)!=='string')return;
  const d=world.getDimension(ID),queue=view(d);
  if(queue.length) {
    try{step(d,queue);}
    catch(e){log('Tick error '+e);}
  }
},1);
system.afterEvents.scriptEventReceive.subscribe(e=>{
  if(!e.id.startsWith('grlive:'))return;
  const p=e.sourceEntity?.typeId==='minecraft:player'?e.sourceEntity:undefined;
  system.run(async()=>{
    try {
      if(p&&e.id==='grlive:enter') await enter(p,e.message.trim());
      else if(p&&e.id==='grlive:exit') exit(p);
      else if(p&&e.id==='grlive:biome') announceBiome(p);
      else if(!e.sourceEntity&&e.id==='grlive:populationprobe') await populationProbe();
      else if(!e.sourceEntity&&e.id==='grlive:probe')await probe(e.message);
      else if(!e.sourceEntity&&e.id==='grlive:nether')await nether();
      else if(!e.sourceEntity&&e.id==='grlive:walkprobe')await walkProbe(e.message);
      else if(!e.sourceEntity&&e.id==='grlive:prefill')await prefill(e.message);
      else if(!e.sourceEntity&&e.id==='grlive:arrivalprobe')await arrivalProbe();
    }catch(e){log('ERROR '+e+' '+e.stack);say(p,String(e));}
  });
});
system.run(()=>log('LOADED'));
