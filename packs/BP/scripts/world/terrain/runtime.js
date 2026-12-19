import {BlockPermutation,BlockVolume,system,world} from '@minecraft/server';
import {betaSeed} from './java-random.js';
import {BetaTerrain,blockIndex} from './terrain.js';
import {BetaCaves} from './caves.js';
import {BetaPopulation,betaBiome} from './population.js';
import {baseAndPatch,coalesce,EXPLICIT_AIR} from './volumes.js';
import {completionKey,completed,mark,near} from './chunk-state.js';
import {cameraPriorityRank,streamIntent,verticalBand,SURFACE_Y} from './stream-policy.js';
import {hiddenRock} from './visible-faces.js';
import {defaultBetaSeed,startMode} from './start-policy.js';

const ID='goldenrock:beta_live', SEED='grlive:seed', RETURN='grlive:return', AUTO='grlive:starter', ARRIVED='grlive:arrived';
const START_MODE='grlive:start-mode', START_CHUNK='grlive:start-chunk';
const dryGround=new Set(['grass_block','dirt','stone','sand','gravel','sandstone'].map(x=>'minecraft:'+x));
const GARGAMEL='-1623774494', STARTER_RADIUS=3, START_RADIUS=3, WARM_TICKS=620, WARM_BUDGET=10;
const WAIT_TEXT='Please wait while your beta world loads...';
const names={
  1:'stone',2:'grass_block',3:'dirt',7:'bedrock',9:'water',10:'lava',
  12:'sand',13:'gravel',14:'gold_ore',15:'iron_ore',16:'coal_ore',17:'oak_log',18:'oak_leaves',21:'lapis_ore',24:'sandstone',56:'diamond_ore',73:'redstone_ore',79:'ice',130:'birch_log',131:'birch_leaves',132:'spruce_log',133:'spruce_leaves',134:'ga:granite',135:'ga:diorite'
};
const wait=()=>new Promise(resolve=>system.runTimeout(resolve,1));
const log=(x)=>console.warn('[Goldenrock terrain] '+x);
const say=(p,x)=>{if(p?.isValid)p.sendMessage('§6Goldenrock §r'+x);};
const coord=v=>Math.floor(v/16);
const time=()=>Date.now();
const permutations=new Map();
let generator,cooperative,active,bootstrap,writerMode='phased',useCache=true, strictWriter=false;
let seedRead=false, seedSnapshot;
const reusableTiles=new Map(), generated=new Map();
let built=0,retries=0,peakPlanStep=0,nativeBuilt=0;
const anchors=new Map();
const regionCache=new Map(), unloadedUntil=new Map(), queuedData=new Set();
let future, futureBuilt=0, futureUsed=0, allowFuture=false, useCameraCone=false, leadKey, leadPending=false, nextLeadTick=0, lastTickAt, smoothTick=50, leadLoads=0;
const LEAD_ID='grlive:lead';
// Non-default reach is enabled only in the disposable benchmark pack.
let testHorizonRadius=4, streamWindowsEnabled=true, startupSkylineEnabled=true, uniformDensityCells=true, cameraStripEnabled=false;
const nearWindow={name:'near'}, horizonWindow={name:'horizon'};
let profileTerrainStages=false, hoistedNoiseAxis=false, fastVeins=true, splitPopulation=false;
const discoverWritableFrontier=true, guardedReveal=true;
let adaptiveArrivalBudget=true, arrivalRadius=7, compactArrivalQueue=false, slicedPopulationSources=false, cachedVeinGeometry=false, overlapArrivalCompute=false, extendFirstView=false, completeOuterRing=true;
const stageHistory=new Map(), stageTotals={};
function markStage(x,z,stage){
  if(!profileTerrainStages)return;
  const key=x+','+z;
  let entry=stageHistory.get(key);
  if(!entry){
    entry={};stageHistory.set(key,entry);
    if(stageHistory.size>512)stageHistory.delete(stageHistory.keys().next().value);
  }
  entry[stage]??=system.currentTick;
}
function phaseProfile(phase){
  if(!profileTerrainStages)return;
  return stageTotals[phase]??={computeMs:0,baseSurfaceMs:0,cavesMs:0,populationMs:0,prepareMs:0,placeMs:0,writes:0,placements:0};
}
function* timedTerrain(work,bucket,stage){
  for(;;){
    const start=time(), part=work.next();
    const elapsed=time()-start;
    bucket.computeMs+=elapsed;
    bucket[stage]+=elapsed;
    if(part.done)return part.value;
    yield part.value;
  }
}
function terrainStageReport(){
  const quantiles=(from,to)=>{
    const intervals=[];
    for(const e of stageHistory.values())if(e[from]!==undefined&&e[to]!==undefined&&e[to]>=e[from])intervals.push(e[to]-e[from]);
    intervals.sort((a,b)=>a-b);
    return {n:intervals.length,p50:intervals[Math.floor(intervals.length*.5)],p90:intervals[Math.floor(intervals.length*.9)]};
  };
  return {tracked:stageHistory.size,counts:Object.fromEntries(['requested','writable','start','placed'].map(k=>
    [k,[...stageHistory.values()].filter(e=>e[k]!==undefined).length])),firstWritable:quantiles('requested','writable'),
    waitForStart:quantiles('writable','start'),writePath:quantiles('start','placed'),totals:stageTotals};
}


function regionState(region){
  if(!regionCache.has(region)){
    regionCache.set(region,world.getDynamicProperty(region));
    if(regionCache.size>192)regionCache.delete(regionCache.keys().next().value);
  }
  return regionCache.get(region);
}
function done(x,z) {
  const {region,digit,mask}=completionKey(x,z);
  return completed(regionState(region),digit,mask);
}
function surfaceDone(x,z,layer='surface'){
  const {region,digit,mask}=completionKey(x,z);
  return completed(regionState(region.replace('grlive:done:', 'grlive:'+layer+':')),digit,mask);
}
function surfaceCommit(x,z,layer='surface'){
  const {region,digit,mask}=completionKey(x,z), key=region.replace('grlive:done:', 'grlive:'+layer+':');
  const state=mark(regionState(key),digit,mask);
  world.setDynamicProperty(key,state);
  regionCache.set(key,state);
}
function isVisible(x,z){return done(x,z)||surfaceDone(x,z)||surfaceDone(x,z,'faces');}
function stagedWriter(){return writerMode==='phased'||writerMode==='faces';}
function doneCommit(x,z) {
  const {region,digit,mask}=completionKey(x,z);
  const state=mark(regionState(region),digit,mask);
  world.setDynamicProperty(region,state);
  regionCache.set(region,state);
  built++;
}
function savedSeed(){
  if(!seedRead){
    seedSnapshot=world.getDynamicProperty(SEED);
    seedRead=true;
  }
  return seedSnapshot;
}
function selectSeed(input) {
  const parsed=betaSeed(input).toString();
  const saved=savedSeed();
  if(saved!==undefined&&saved!==parsed)throw Error('This save already has a different Beta seed. Use a new disposable world.');
  if(saved===undefined){
    world.setDynamicProperty(SEED,parsed);
    seedSnapshot=parsed;
  }
  return parsed;
}
function core() {
  const seed=savedSeed();
  if(typeof seed!=='string') return;
  if(!generator){
    const value=BigInt(seed), terrain=new BetaTerrain(value,useCache,uniformDensityCells,hoistedNoiseAxis), caves=new BetaCaves(value,useCache);
    const population=new BetaPopulation(value,terrain,true,fastVeins,slicedPopulationSources,cachedVeinGeometry);
    generator=(x,z)=>population.populate(x,z,caves.carve(x,z,terrain.surface(x,z)));
    cooperative=function*(x,z,profile,from=0,to=128,carved){
      if(!carved){
        const ground=terrain.surfaceSteps(x,z);
        const surface=yield* (profile?timedTerrain(ground,profile,'baseSurfaceMs'):ground);
        const carving=caves.carveSteps(x,z,surface);
        carved=yield* (profile?timedTerrain(carving,profile,'cavesMs'):carving);
      }
      const decorating=population.steps(x,z,carved,from,to);
      return yield* (profile?timedTerrain(decorating,profile,'populationMs'):decorating);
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
function writerReady(d,p){
  const key=p.x+','+p.z, tick=system.currentTick;
  if((unloadedUntil.get(key)??0)>tick)return false;
  if(loaded(d,p.x,p.z)){
    unloadedUntil.delete(key);
    if(profileTerrainStages)markStage(p.x,p.z,'writable');
    return true;
  }
  unloadedUntil.set(key,tick+3);
  if(unloadedUntil.size>384)unloadedUntil.delete(unloadedUntil.keys().next().value);
  return false;
}
function point(cx,cz,x,y,z){return{x:cx*16+x,y,z:cz*16+z};}
function* plan(p) {
  const data=yield* writerData(p.x,p.z);
  yield* (writerMode==='slabs'?baseAndPatch(data):coalesce(data));
}
function permutationFor(id){
  let permutation=permutations.get(id);
  if(!permutation){
    const name=id===0||id===EXPLICIT_AIR?'air':names[id];
    const states=name.endsWith('_leaves')?{persistent_bit:false,update_bit:false}:name.endsWith('_log')?{pillar_axis:'y'}:undefined;
    permutation=BlockPermutation.resolve(name.includes(':')?name:'minecraft:'+name,states);
    permutations.set(id,permutation);
  }
  return permutation;
}
function write(d,p,box) {
  const {x,y,z,x1,y1,z1,id}=box;
  const a=point(p.x,p.z,x,y,z),b=point(p.x,p.z,x1,y1,z1);
  d.fillBlocks(new BlockVolume(a,b),permutationFor(id));
}
function* structurePlan(d,p){
  core();
  const blockData=yield* cooperative(p.x,p.z), manager=world.structureManager;
  const template=manager.createEmpty('grlive:bench_chunk',{x:16,y:128,z:16});
  try{
    for(let x=0;x<16;x++)for(let z=0;z<16;z++){
      for(let y=0;y<128;y++){
        const id=blockData[blockIndex(x,y,z)];
        if(id)template.setBlockPermutation({x,y,z},permutationFor(id));
      }
      if((z&1)===1)yield;
    }
    manager.place(template,d,point(p.x,p.z,0,0,0),{includeEntities:false});
    if(!savedFloor(d,p.x,p.z))throw Error('Benchmark structure placement was not synchronous');
  }finally{manager.delete(template);}
}
function clearReusableTile(phase){
  const keys=phase?[phase]:Array.from(reusableTiles.keys());
  for(const key of keys){
    const previous=reusableTiles.get(key);
    reusableTiles.delete(key);
    if(previous)world.structureManager.delete(previous.template);
  }
}
function* getChunkData(p,phase){
  const key=p.x+','+p.z,stored=generated.get(key);
  if(stored){
    if(queuedData.delete(key))futureUsed++;
    if(stored instanceof Uint8Array)return stored;
    if(phase==='surface')return stored.blocks;
    if(phase==='below')return yield* cooperative(p.x,p.z,phaseProfile(phase),0,SURFACE_Y,stored.blocks.slice());
  }
  core();
  const band=splitPopulation&&(phase==='surface'||phase==='below')?verticalBand(phase):{from:0,to:128};
  const data=yield* cooperative(p.x,p.z,phaseProfile(phase),band.from,band.to);
  if(phase==='surface'||phase==='faces'){
    generated.set(key,band.from===SURFACE_Y?{blocks:data}:data);
    if(generated.size>48){
      const first=generated.keys().next().value;
      generated.delete(first);queuedData.delete(first);
    }
  }
  return data;
}
function* reusedStructurePlan(d,p,phase='full'){
  const data=yield* getChunkData(p,phase), manager=world.structureManager;
  const {from,to}=verticalBand(phase);
  let tile=reusableTiles.get(phase);
  if(!tile){
    tile={template:manager.createEmpty('grlive:reuse_'+phase,{x:16,y:to-from,z:16}),shadow:new Uint8Array(32768)};
    reusableTiles.set(phase,tile);
  }
  const {template,shadow}=tile, profile=phaseProfile(phase);
  const unchanged=phase==='faces'||phase==='infill'?hiddenRock(data):undefined;
  try{
    for(let x=0;x<16;x++)for(let z=0;z<16;z++){
      const start=blockIndex(x,0,z), started=profile?time():0;
      let writes=0;
      for(let y=from;y<to;y++){
        const i=start+y;
        const id=phase==='faces'&&unchanged?.[i]?0:phase==='infill'?(y<SURFACE_Y?data[i]||EXPLICIT_AIR:unchanged?.[i]?data[i]:0):data[i];
        if(id===shadow[i])continue;
        const permutation=phase==='infill'&&id===0?undefined:permutationFor(id);
        template.setBlockPermutation({x,y:y-from,z},permutation);
        shadow[i]=id;
        if(profile)writes++;
      }
      if(profile){profile.prepareMs+=time()-started;profile.writes+=writes;}
      if((z&3)===3)yield;
    }
    const placing=profile?time():0;
    manager.place(template,d,point(p.x,p.z,0,from,0),{includeEntities:false});
    if(profile){profile.placeMs+=time()-placing;profile.placements++;}
    if(phase!=='surface'&&phase!=='faces'&&!savedFloor(d,p.x,p.z))throw Error('Reusable structure placement was not synchronous');
    if(phase!=='surface'&&phase!=='faces')generated.delete(p.x+','+p.z);
  }catch(e){
    clearReusableTile(phase);
    throw e;
  }
}
function abandonActive(){
  const job=active;
  active=undefined;
  job?.work.return?.();
}
function stampStarter(d,p){
  if(savedSeed()!==GARGAMEL||
     Math.abs(p.x)>STARTER_RADIUS||Math.abs(p.z)>STARTER_RADIUS)return false;
  const key='grstarter:chunk_'+(p.x+32)+'_'+(p.z+32);
  try{
    const tile=world.structureManager.get(key);
    if(!tile)return false;
    world.structureManager.place(tile,d,point(p.x,p.z,0,0,0),{includeEntities:false});
    if(!savedFloor(d,p.x,p.z))return false;
    doneCommit(p.x,p.z);
    nativeBuilt++;
    return true;
  }catch(e){log('Starter tile not usable '+key+': '+e);return false;}
}
function prepareFuture(d,queue,deadline){
  if(!allowFuture||!stagedWriter()||queuedData.size>=5||time()>=deadline)return;
  if(future){
    const p=future;
    if(done(p.x,p.z)||generated.has(p.key)||!queue.some(q=>q.x===p.x&&q.z===p.z)){
      future=undefined;
    }
  }
  if(!future){
    const p=queue.find(q=>!isVisible(q.x,q.z)&&!generated.has(q.x+','+q.z)&&!writerReady(d,q));
    if(!p)return;
    core();
    future={x:p.x,z:p.z,key:p.x+','+p.z,work:cooperative(p.x,p.z)};
  }
  while(time()<deadline){
    const p=future,it=p.work.next();
    if(it.done){
      generated.set(p.key,it.value);queuedData.add(p.key);futureBuilt++;
      if(generated.size>48){const first=generated.keys().next().value;generated.delete(first);queuedData.delete(first);}
      future=undefined;
      return;
    }
  }
}
function step(d,candidates,budget=6) {
  const start=time();
  if(profileTerrainStages)for(const p of candidates)if(!isVisible(p.x,p.z))markStage(p.x,p.z,'requested');
  let checked;
  try {
    while(time()-start<budget) {
      if(!active){
        const next=candidates.find(p=>!(p.intent==='surface'?isVisible(p.x,p.z):done(p.x,p.z))&&writerReady(d,p));
        if(!next)return;
        if(stampStarter(d,next))continue;
        if(future&&future.x===next.x&&future.z===next.z)future=undefined;
        const phase=stagedWriter()?(next.intent==='surface'?(writerMode==='faces'?'faces':'surface'):surfaceDone(next.x,next.z)?'below':surfaceDone(next.x,next.z,'faces')?'infill':'full'):'full';
        const work=writerMode==='reused'||stagedWriter()?reusedStructurePlan(d,next,phase):writerMode==='structure'?structurePlan(d,next):plan(next);
        if(profileTerrainStages)markStage(next.x,next.z,'start');
        active={...next,phase,work,pending:undefined};
      }
      const p=active;
      if(checked!==p){
        if(!loaded(d,p.x,p.z)){abandonActive();retries++;return;}
        checked=p;
      }
      if(!p.pending){
        const startPlan=time();
        p.pending=p.work.next();
        peakPlanStep=Math.max(peakPlanStep,time()-startPlan);
      }
      if(p.pending.done){
        if(p.phase==='surface'||p.phase==='faces')surfaceCommit(p.x,p.z,p.phase);
        else doneCommit(p.x,p.z);
        if(profileTerrainStages)markStage(p.x,p.z,'placed');
        active=undefined;
        continue;
      }
      if(p.pending.value!==undefined)write(d,p,p.pending.value);
      p.pending=undefined;
    }
  } catch(e) {
    abandonActive();
    retries++;
    if(!strictWriter&&['phased','faces','reused','structure'].includes(writerMode)){
      log('Native writer unavailable; switching to exact volume writes: '+e);
      writerMode='volumes';
      try{clearReusableTile();}catch{}
      generated.clear();
      return;
    }
    log('writer stopped: '+e);
    throw e;
  }
}
function rollingLead(d,position){
  const now=system.currentTick;
  if(leadPending||now<nextLeadTick)return;
  try{
    const manager=world.tickingAreaManager;
    if(!manager)return;
    const current=manager.hasTickingArea(LEAD_ID);
    if(!position){
      if(current)manager.removeTickingArea(LEAD_ID);
      leadKey=undefined;
      return;
    }
    const {cx,cz,vx,vz}=position;
    const reach=stagedWriter()?5:4;
    const a=Math.floor((cx+vx*reach)/2)*2, b=Math.floor((cz+vz*reach)/2)*2, key=a+','+b;
    if(leadKey===key&&current)return;
    nextLeadTick=now+40;
    // No need to pin an area the engine already loaded or the writer already filled.
    if(near(a,b,0,0,1).every(q=>done(q.x,q.z)||loaded(d,q.x,q.z)))return;
    if(current)manager.removeTickingArea(LEAD_ID);
    leadKey=undefined;
    const options={dimension:d,from:point(a,b,-32,64,-32),to:point(a,b,47,64,47)};
    if(!manager.hasCapacity(options))return;
    leadPending=true;
    manager.createTickingArea(LEAD_ID,options).then(()=>{leadKey=key;leadLoads++;},()=>{}).finally(()=>{leadPending=false;});
  }catch(e){leadPending=false;log('Ahead-of-player load skipped: '+e);}
}
// Keep both old and new windows only during handoff; never pin an entire render radius.
function releaseWindow(manager,state){
  state.desired=undefined;
  if(state.held&&manager.hasTickingArea(state.held.id))manager.removeTickingArea(state.held.id);
  state.held=undefined;
}
function streamWindow(d,manager,state,request){
  const now=system.currentTick;
  if(!request){releaseWindow(manager,state);return;}
  state.desired=request.key;
  if(state.pending||now<(state.due??0))return;
  if(state.held?.key===request.key&&manager.hasTickingArea(state.held.id))return;
  if(!request.needed()){
    if(state.held?.key!==request.key)releaseWindow(manager,state);
    return;
  }
  const a='grlive:'+state.name+'_a', b='grlive:'+state.name+'_b';
  const id=state.held?.id===a?b:a;
  if(manager.hasTickingArea(id))manager.removeTickingArea(id);
  if(!manager.hasCapacity(request.options)){state.due=now+20;return;}
  state.pending=true;
  void(async()=>{
    let timer;
    try{
      const deadline=new Promise((_,reject)=>{timer=system.runTimeout(()=>reject(Error('stream load timeout')),80);});
      await Promise.race([manager.createTickingArea(id,request.options),deadline]);
      if(state.desired!==request.key){
        if(manager.hasTickingArea(id))manager.removeTickingArea(id);
        return;
      }
      if(state.held&&manager.hasTickingArea(state.held.id))manager.removeTickingArea(state.held.id);
      state.held={id,key:request.key,rect:request.rect};
      state.loads=(state.loads??0)+1;
    } catch {
      if(manager.hasTickingArea(id))manager.removeTickingArea(id);
      state.failures=(state.failures??0)+1;
    } finally {
      system.clearRun(timer);
      state.pending=false;state.due=system.currentTick+request.cooldown;
    }
  })();
}
function planStreamWindows(d,focus,safety){
  if(!streamWindowsEnabled||!stagedWriter()||system.currentTick%4!==0)return;
  try{
    const manager=world.tickingAreaManager;
    if(!manager)return;
    if(!focus){releaseWindow(manager,nearWindow);releaseWindow(manager,horizonWindow);return;}
    const box=(x0,z0,x1,z1)=>({dimension:d,from:point(x0,z0,0,64,0),to:point(x1,z1,15,64,15)});
    const a=safety??focus, {cx,cz}=focus;
    streamWindow(d,manager,nearWindow,{
      key:a.cx+','+a.cz,options:box(a.cx-1,a.cz-1,a.cx+1,a.cz+1),cooldown:12,
      needed:()=>near(a.cx,a.cz,0,0,1).some(q=>!done(q.x,q.z)&&!loaded(d,q.x,q.z))
    });
    const lookLength=Math.hypot(focus.lookX??0,focus.lookZ??0);
    const travelLength=Math.hypot(focus.hx,focus.hz);
    const alignment=(focus.hx*(focus.lookX??0)+focus.hz*(focus.lookZ??0))/Math.max(.01,lookLength*travelLength);
    const camera=cameraStripEnabled&&lookLength>.2&&(!focus.moving||alignment<.88);
    const hx=camera?focus.lookX:focus.hx, hz=camera?focus.lookZ:focus.hz;
    if(Math.abs(hx)+Math.abs(hz)<.2){releaseWindow(manager,horizonWindow);return;}
    const alongX=Math.abs(hx)>=Math.abs(hz), principal=alongX?hx:hz, transverse=alongX?hz:hx;
    const sign=principal>0?1:-1;
    const side=camera?Math.round(4*transverse/Math.abs(principal)):0;
    // Turn recovery uses the nearer horizon; normal travel keeps its deeper strip.
    const x=camera?cx:2*Math.round(cx/2),z=camera?cz:2*Math.round(cz/2);
    const inner=camera?3:6,outer=inner+2;
    const f=Math.min(sign*inner,sign*outer), g=Math.max(sign*inner,sign*outer);
    const x0=x+(alongX?f:side-2),z0=z+(alongX?side-2:f),x1=x+(alongX?g:side+2),z1=z+(alongX?side+2:g);
    streamWindow(d,manager,horizonWindow,{
      key:[x0,z0,x1,z1].join(','),rect:{x0,z0,x1,z1,camera},options:box(x0,z0,x1,z1),cooldown:camera?12:32,
      needed:()=>{
        for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)
          if((camera||!isVisible(x,z))&&!loaded(d,x,z))return true;
        return false;
      }
    });
  }catch(e){log('Stream window skipped: '+e);}
}
function sweepWritableHorizon(d,anchor,cx,cz,look,offer){
  let sweep=anchor.horizonSweep;
  if(!sweep||sweep.cx!==cx||sweep.cz!==cz){
    sweep={cx,cz,ring:5,cursor:0,occupied:false,empty:0,after:0,ready:new Map()};
    anchor.horizonSweep=sweep;
  }
  const tick=system.currentTick;
  if(tick>=sweep.after){
    const stop=time()+2;
    // Spread discovery across ticks; the engine's writable frontier sets the distance.
    for(let probes=0;probes<24&&time()<stop;probes++){
      const r=sweep.ring,span=2*r,i=sweep.cursor,edge=Math.floor(i/span),along=i%span;
      const dx=edge===0?along-r:edge===1?r:edge===2?r-along:-r;
      const dz=edge===0?-r:edge===1?along-r:edge===2?r:r-along;
      const x=cx+dx,z=cz+dz,key=x+','+z;
      if(loaded(d,x,z)){
        sweep.occupied=true;
        if(!isVisible(x,z))sweep.ready.set(key,{x,z});
      }else sweep.ready.delete(key);
      if(++sweep.cursor===span*4){
        sweep.empty=sweep.occupied?0:sweep.empty+1;
        sweep.ring++;
        sweep.cursor=0;
        sweep.occupied=false;
        if(sweep.empty===2){
          sweep.ring=5;sweep.empty=0;sweep.after=tick+20;
          break;
        }
      }
    }
  }
  for(const [key,q] of sweep.ready){
    if(isVisible(q.x,q.z)){sweep.ready.delete(key);continue;}
    const dx=q.x-cx,dz=q.z-cz,r=Math.max(Math.abs(dx),Math.abs(dz));
    const facing=(dx*look.x+dz*look.z)/Math.hypot(dx,dz);
    offer(q,340+r*18-facing*28,'surface');
  }
}
function view(d) {
  const locations=new Map();
  const offer=(p,score,requested)=>{
    const intent=stagedWriter()?requested:'full';
    const key=p.x+','+p.z, previous=locations.get(key);
    if(!previous||(intent==='full'&&previous.intent!=='full')||(previous.intent===intent&&previous.score>score))locations.set(key,{x:p.x,z:p.z,score,intent});
  };
  let lead,focus,safety;
  const players=world.getAllPlayers();
  const ids=new Set();
  for(const p of players){
    if(p.dimension.id!==ID)continue;
    ids.add(p.id);
    const pos=p.location, cx=coord(pos.x),cz=coord(pos.z);
    if(streamWindowsEnabled&&system.currentTick%4===0&&!safety&&
       near(cx,cz,0,0,1).some(q=>!done(q.x,q.z)&&!loaded(d,q.x,q.z)))safety={cx,cz};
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
    let vx=0,vz=0,viewX=0,viewZ=0,facingX=0,facingZ=0;
    if(anchor) {
      const dx=pos.x-anchor.last.x,dz=pos.z-anchor.last.z;
      anchor.dx=(anchor.dx??0)*.88+dx*.12;
      anchor.dz=(anchor.dz??0)*.88+dz*.12;
      const speed=Math.max(Math.abs(anchor.dx),Math.abs(anchor.dz));
      if(speed>.035){
        vx=Math.abs(anchor.dx)>.4*speed?Math.sign(anchor.dx):0;
        vz=Math.abs(anchor.dz)>.4*speed?Math.sign(anchor.dz):0;
        lead??={cx,cz,vx,vz};
      }else if(stagedWriter()){
        const dir=p.getViewDirection(), dominant=Math.max(Math.abs(dir.x),Math.abs(dir.z));
        if(dominant>.25){
          viewX=Math.abs(dir.x)>.55*dominant?Math.sign(dir.x):0;
          viewZ=Math.abs(dir.z)>.55*dominant?Math.sign(dir.z):0;
          lead??={cx,cz,vx:viewX,vz:viewZ};
        }
      }
      if(useCameraCone){
        if(anchor.lookTick===undefined||system.currentTick-anchor.lookTick>=4){
          const angle=p.getViewDirection();
          anchor.lookTick=system.currentTick;
          anchor.lookX=angle.x;anchor.lookZ=angle.z;
        }
        facingX=anchor.lookX;facingZ=anchor.lookZ;
      }
      anchor.last=pos;
      if((p.isOnGround||p.isSwimming)&&pos.y>=1)anchor.safe=pos;
    }
    // Keep the surroundings safe first; then favor the visible corridor ahead.
    for(const q of near(cx,cz,0,0,4)){
      const dx=q.x-cx,dz=q.z-cz,ring=Math.max(Math.abs(dx),Math.abs(dz));
      const front=vx*dx+vz*dz;
      const priority=streamIntent(dx,dz,vx,vz);
      const rank=useCameraCone?cameraPriorityRank(priority,dx,dz,facingX,facingZ):priority.rank-(priority.intent==='surface'&&(viewX*dx+viewZ*dz)>0?28:0);
      offer(q,stagedWriter()?rank:128*ring+q.score-(ring>2&&front>0?90:0),priority.intent);
    }
    const shouldAim=(streamWindowsEnabled||testHorizonRadius>4)&&stagedWriter();
    if(shouldAim&&anchor&&(anchor.farLookTick===undefined||system.currentTick-anchor.farLookTick>=4)){
      anchor.farLook=p.getViewDirection();anchor.farLookTick=system.currentTick;
    }
    const heading=anchor?.farLook??{x:0,z:0};
    if(shouldAim)focus??={cx,cz,hx:vx||vz?vx:heading.x,hz:vx||vz?vz:heading.z,lookX:heading.x,lookZ:heading.z,moving:!!(vx||vz)};
    if(discoverWritableFrontier&&shouldAim&&anchor&&testHorizonRadius===4)sweepWritableHorizon(d,anchor,cx,cz,heading,offer);
    const rect=streamWindowsEnabled?horizonWindow.held?.rect:undefined;
    if(rect)for(let x=rect.x0;x<=rect.x1;x++)for(let z=rect.z0;z<=rect.z1;z++){
      const r=Math.max(Math.abs(x-cx),Math.abs(z-cz));
      if(r>=(rect.camera?2:5)&&!isVisible(x,z))offer({x,z},rect.camera?150+r*5:1000+r*24,'surface');
    }
    if(stagedWriter()&&testHorizonRadius>4){
      const look=heading;
      const offerOuter=(dx,dz,r)=>{
        const x=cx+dx,z=cz+dz;
        if(isVisible(x,z))return;
        const alignment=(dx*look.x+dz*look.z)/Math.hypot(dx,dz);
        offer({x,z},1000+r*24-10*alignment,'surface');
      };
      for(let r=5;r<=testHorizonRadius;r++){
        for(let dx=-r;dx<=r;dx++){offerOuter(dx,-r,r);offerOuter(dx,r,r);}
        for(let dz=-r+1;dz<r;dz++){offerOuter(-r,dz,r);offerOuter(r,dz,r);}
      }
    }
    const hx=vx||vz?vx:viewX, hz=vx||vz?vz:viewZ, reach=stagedWriter()?5:4;
    if(hx||hz)for(const q of near(cx+hx*reach,cz+hz*reach,0,0,2)){
      const ring=Math.max(Math.abs(q.x-cx),Math.abs(q.z-cz));
      if(ring>4){
        const priority=streamIntent(q.x-cx,q.z-cz,hx,hz);
        const rank=useCameraCone?cameraPriorityRank(priority,q.x-cx,q.z-cz,facingX,facingZ):priority.rank;
        offer(q,stagedWriter()?rank:128*ring+q.score-120,priority.intent);
      }
    }
  }
  for(const id of anchors.keys())if(!ids.has(id))anchors.delete(id);
  planStreamWindows(d,focus??(safety&&{...safety,hx:0,hz:0}),safety);
  rollingLead(d,lead);
  return Array.from(locations.values()).sort((a,b)=>a.score-b.score);
}
function scanLanding(d, cx,cz, search=1) {
  for(const {x:ax,z:az} of near(cx,cz,0,0,search)) {
    if(!done(ax,az)||!savedFloor(d,ax,az))continue;
    for(let x=3;x<14;x+=2)for(let z=3;z<14;z+=2)for(let y=125;y>55;y--){
      const pos=point(ax,az,x,y,z);
      const type=d.getBlock(pos)?.typeId;
      if(!dryGround.has(type))continue;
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
async function construct(d,targets,maxTicks=900,budget=6,onProgress) {
  const start=system.currentTick;
  while(targets.some(p=>!done(p.x,p.z))){
    if(system.currentTick-start>=maxTicks)throw Error('Terrain did not finish loading: '+targets.filter(p=>!done(p.x,p.z)).map(p=>p.x+','+p.z+':'+loaded(d,p.x,p.z)).join(' '));
    step(d,targets,budget);
    if(onProgress&&system.currentTick%8===0)onProgress(targets.filter(p=>done(p.x,p.z)).length,targets.length);
    await wait();
  }
  return system.currentTick-start;
}
function savedFloor(d,cx,cz) {
  try{return d.getBlock(point(cx,cz,8,0,8))?.typeId==='minecraft:bedrock';}
  catch{return false;}
}
async function waitForSavedLanding(d,ticks=200,cx=0,cz=0) {
  let readyStreak=0;
  let i=0;
  for(;i<ticks;i++){
    // Finishing the dimension's generation job, and reloading its saved
    // target chunk, are different operations. A saved completion bit does
    // not imply that getBlock can read this chunk on the current tick.
    if(savedFloor(d,cx,cz)){ if(++readyStreak===2)return i; }
    else readyStreak=0;
    await wait();
  }
  throw Error('Saved Beta spawn chunk did not load. No teleport attempted.');
}
function landingForSeed(d,seed) {
  if(seed===GARGAMEL&&d.getBlock({x:8,y:76,z:14})?.typeId==='minecraft:grass_block'&&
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
function rememberStartMode(){
  const previous=world.getDynamicProperty(START_MODE);
  const mode=startMode(previous,typeof savedSeed()==='string'?Infinity:world.getAbsoluteTime());
  if(previous!==mode)world.setDynamicProperty(START_MODE,mode);
  return mode;
}
function worldSeed(){
  try{
    if(world.getPackSettings?.()['goldenrock:beta_seed']==='gargamel')return GARGAMEL;
  }catch{}
  let value;
  try{value=world.seed;}catch(e){log('Bedrock seed unavailable: '+e);}
  return defaultBetaSeed(value);
}
async function chooseStartChunk(seed) {
  const previous=world.getDynamicProperty(START_CHUNK);
  if(typeof previous==='string')return JSON.parse(previous);
  if(world.getDynamicProperty(AUTO)!==undefined||seed===GARGAMEL)return {x:0,z:0};
  const terrain=new BetaTerrain(BigInt(seed));
  const offsets=near(0,0,0,0,15);
  for(const {x:ax,z:az} of offsets){
    // Sample every third chunk outside the immediate spawn region.
    if((Math.abs(ax)>1||Math.abs(az)>1)&&(ax%3!==0||az%3!==0))continue;
    const work=terrain.surfaceSteps(ax,az);
    let part=work.next(), deadline=time()+4;
    while(!part.done){
      if(time()>=deadline){await wait();deadline=time()+4;}
      part=work.next();
    }
    const blocks=part.value;
    for(let x=3;x<14;x+=2)for(let z=3;z<14;z+=2)for(let y=125;y>=63;y--){
      const block=blocks[blockIndex(x,y,z)];
      if(!block)continue;
      if([1,2,3,12,13,24].includes(block)){
        const center={x:ax,z:az};
        world.setDynamicProperty(START_CHUNK,JSON.stringify(center));
        return center;
      }
      break;
    }
    await wait();
  }
  const center={x:0,z:0};
  world.setDynamicProperty(START_CHUNK,JSON.stringify(center));
  return center;
}
async function holdStartArea(d,center,work,radius=1,minRadius=1,onLoading) {
  const {x,z}=center, id=minRadius>1?'grlive:arrival_view':'grlive:arrival_core';
  const manager=world.tickingAreaManager;
  const optionsFor=r=>({dimension:d,from:point(x,z,-r*16,64,-r*16),to:point(x,z,r*16+15,64,r*16+15)});
  let options=optionsFor(radius);
  if(!manager){
    // Commands allow at most 100 chunks per area; Script API capacity is separate.
    if(radius>4){radius=4;options=optionsFor(radius);}
    const {from,to}=options;
    return area(d,'grlive_boot',`${from.x} 64 ${from.z} ${to.x} 64 ${to.z}`,()=>work(radius));
  }
  while(radius>minRadius&&!manager.hasCapacity(options))options=optionsFor(--radius);
  if(minRadius>1&&!manager.hasCapacity(options))throw Error('Bedrock could not reserve the complete arrival area');
  let timer;
  try {
    const timeout=new Promise((_,reject)=>{timer=system.runTimeout(()=>reject(Error('Beta spawn area did not load: '+id+' radius '+radius)),minRadius>1?400:200);});
    const loading=Promise.race([manager.createTickingArea(id,options),timeout]);
    if(onLoading){
      let settled=false;
      void loading.then(()=>{settled=true;},()=>{settled=true;});
      await onLoading(()=>settled);
    }
    await loading;
    system.clearRun(timer);
    timer=undefined;
    return await work(radius);
  } finally {
    if(timer!==undefined)system.clearRun(timer);
    if(manager.hasTickingArea(id))manager.removeTickingArea(id);
  }
}
// Sample the same forward footprint in every startup arm, including unbuilt tiles.
function startupFootprint(x,z){
  const result=[];
  for(let dx=-5;dx<=3;dx++)for(let dz=-2;dz<=6;dz++){
    const r=Math.max(Math.abs(dx),Math.abs(dz));
    const f=-.5*dx+.8660254037844386*dz, side=Math.abs(.8660254037844386*dx+.5*dz);
    const front=f>0&&side<=f*1.1;
    result.push({x:x+dx,z:z+dz,r,f,side,front});
  }
  return result;
}
function startupSample(points,elapsed){
  const forward=[];
  for(let r=2;r<=6;r++){
    const entries=points.filter(p=>p.front&&p.r===r);
    forward.push({r,tally:entries.length,placed:entries.filter(p=>isVisible(p.x,p.z)).length,
      full:entries.filter(p=>done(p.x,p.z)).length});
  }
  return {elapsed,forward,placed:points.filter(p=>isVisible(p.x,p.z)).length,
    full:points.filter(p=>done(p.x,p.z)).length};
}
async function frontWarmProbe(d,center,balanced=false,arrive,progress){
  const manager=world.tickingAreaManager,id='grlive:front_probe',start=system.currentTick;
  const {x,z}=center, points=startupFootprint(x,z);
  const bounds={dimension:d,from:point(x,z,-80,64,-32),to:point(x,z,63,64,111)};
  if(!manager?.hasCapacity(bounds))throw Error('Directional probe rectangle unavailable');
  let timer;
  let at430,joined=false;
  try{
    const timeout=new Promise((_,reject)=>{timer=system.runTimeout(()=>reject(Error('Spawn skyline area timed out')),arrive?80:200);});
    await Promise.race([manager.createTickingArea(id,bounds),timeout]);
    const core=near(x,z,0,0,1);
    await construct(d,core,arrive?300:900,WARM_BUDGET);
    const coreTicks=system.currentTick-start;
    const rank=p=>{
      if(p.intent==='full')return p.r*20+p.side;
      if(p.front)return 100+p.r*7+p.side*5;
      return 230+p.r*22;
    };
    const plan=points.map(p=>({...p,intent:p.r<=1||(p.r===2&&p.front&&p.side<=1.4)?'full':'surface'}))
      .sort((a,b)=>rank(a)-rank(b)||a.x-b.x||a.z-b.z);
    const needed=p=>p.intent==='full'?!done(p.x,p.z):!isVisible(p.x,p.z);
    let frontTicks,playableTicks;
    if (balanced){
      const forward=plan.filter(p=>p.front&&p.r>=4);
      const playable=points.filter(p=>p.r<=2).sort((a,b)=>a.r-b.r||b.f-a.f);
      const rankBacklog=plan.filter(p=>p.r>2&&p.front);
      const fullBand=playable.every(p=>done(p.x,p.z));
      const safePlan=playable.map(p=>({...p,intent:'full'}));
      const workForFront=plan.filter(p=>p.intent==='full'||p.front);
      const getFront=()=>forward.filter(p=>isVisible(p.x,p.z)).length;
      let switchToNear=fullBand;
      while(system.currentTick-start<760){
        const elapsed=system.currentTick-start, delivered=getFront();
        if(!at430&&elapsed>=430)at430=startupSample(points,elapsed);
        if(frontTicks===undefined&&delivered>=13)frontTicks=elapsed;
        if(delivered>=13||elapsed>=340)switchToNear=true;
        const nearReady=safePlan.every(p=>done(p.x,p.z));
        if(progress&&elapsed%8===0)progress(safePlan.filter(p=>done(p.x,p.z)).length,delivered);
        if(playableTicks===undefined&&nearReady)playableTicks=elapsed;
        if(nearReady&&delivered>=13)break;
        if(!switchToNear)step(d,workForFront,WARM_BUDGET);
        else if(!nearReady)step(d,safePlan,WARM_BUDGET);
        else step(d,rankBacklog,WARM_BUDGET);
        await wait();
      }
    }else{
      while(system.currentTick-start<760&&plan.some(needed)){
        if(!at430&&system.currentTick-start>=430)at430=startupSample(points,system.currentTick-start);
        step(d,plan,WARM_BUDGET);
        await wait();
      }
    }
    at430??=startupSample(points,Math.min(430,system.currentTick-start));
    const landing=scanLanding(d,x,z)??oceanLanding(d,center);
    if(!landing||!core.every(p=>done(p.x,p.z)))throw Error('Directional probe missing safe landing');
    const elapsed=system.currentTick-start;
    const final=startupSample(points,elapsed);
    const stats={coreTicks,frontTicks,playableTicks,at430,final,allTicks:elapsed,landing};
    if(arrive){
      const landingCore=near(coord(landing.x),coord(landing.z),0,0,1).every(p=>done(p.x,p.z));
      if(!landingCore||final.full<25||frontTicks===undefined)return false;
      joined=await arrive(landing,{...stats,ready:final.full,target:points.length,
        skyline:true,frontReady:final.forward.filter(b=>b.r>=4).reduce((n,b)=>n+b.placed,0)});
      return joined;
    }
    return stats;
  }finally{
    system.clearRun(timer);
    const remove=()=>{try{if(manager.hasTickingArea(id))manager.removeTickingArea(id);}catch{}};
    // Let Bedrock begin streaming the destination before releasing the initial skyline.
    if(joined)system.runTimeout(remove,24);else{if(arrive)abandonActive();remove();}
  }
}
async function warmLanding(d,center,radius,progress,atCheckpoint){
  const {x,z}=center,start=system.currentTick;
  const core=near(x,z,0,0,1);
  const targets=near(x,z,0,0,radius).sort((a,b)=>
    Math.max(Math.abs(a.x-x),Math.abs(a.z-z))-Math.max(Math.abs(b.x-x),Math.abs(b.z-z))||a.score-b.score);
  const refresh=()=>progress?.(targets.filter(p=>done(p.x,p.z)).length,targets.length);
  await construct(d,core,900,WARM_BUDGET,refresh);
  const coreTicks=system.currentTick-start;
  const stop=system.currentTick+WARM_TICKS;
  let sampled=false;
  while(targets.some(p=>!done(p.x,p.z))&&system.currentTick<stop){
    if(atCheckpoint&&!sampled&&system.currentTick-start>=430){sampled=true;atCheckpoint(system.currentTick-start);}
    step(d,targets,WARM_BUDGET);
    if(system.currentTick%8===0)refresh();
    await wait();
  }
  await waitForSavedLanding(d,200,x,z);
  if(atCheckpoint&&!sampled)atCheckpoint(Math.min(430,system.currentTick-start));
  return {coreTicks,ready:targets.filter(p=>done(p.x,p.z)).length,
    target:targets.length,ticks:system.currentTick-start};
}
// Diagnostic only: prototype an exact outer band under a fixed join budget.
async function skylineWarmProbe(d,center,radius) {
  const start=system.currentTick, {x,z}=center;
  const ring=p=>Math.max(Math.abs(p.x-x),Math.abs(p.z-z));
  const nearSafe=near(x,z,0,0,1);
  const plan=near(x,z,0,0,radius).sort((a,b)=>ring(a)-ring(b)||a.score-b.score)
    .map(p=>({...p,intent:ring(p)<=2?'full':'surface'}));
  await construct(d,nearSafe,900,WARM_BUDGET);
  const coreTicks=system.currentTick-start;
  const needed=p=>p.intent==='full'?!done(p.x,p.z):!isVisible(p.x,p.z);
  while(system.currentTick-start<430&&plan.some(needed)){
    step(d,plan,WARM_BUDGET);
    await wait();
  }
  await waitForSavedLanding(d,200,x,z);
  const rims=[];
  for(let r=0;r<=radius;r++){
    const entries=plan.filter(p=>ring(p)===r);
    rims.push({r,tally:entries.length,full:entries.filter(p=>done(p.x,p.z)).length,
      placed:entries.filter(p=>isVisible(p.x,p.z)).length});
  }
  return {coreTicks,ready:plan.filter(p=>done(p.x,p.z)).length,target:plan.length,
    visible:plan.filter(p=>isVisible(p.x,p.z)).length,rims,ticks:system.currentTick-start};
}
function oceanLanding(d,center){
  // Rare landless seed: build a small platform at sea level, but only in clear air.
  const a=point(center.x,center.z,8,64,8);
  const floor=d.getBlock(a)?.typeId;
  if(floor!=='minecraft:air'&&floor!=='minecraft:oak_planks')return;
  for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(let dy=0;dy<=2;dy++)
    if(d.getBlock({x:a.x+dx,y:a.y+dy,z:a.z+dz})?.typeId!==(dy===0?floor:'minecraft:air'))return;
  if(floor==='minecraft:air')d.fillBlocks(new BlockVolume({x:a.x-1,y:a.y,z:a.z-1},{x:a.x+1,y:a.y,z:a.z+1}),BlockPermutation.resolve('minecraft:oak_planks'));
  return {x:a.x+.5,y:a.y+1,z:a.z+.5};
}
async function warmDataDuringReservation(p,x,z,settled){
  const candidates=near(x,z,0,0,2);
  let builtAhead=0;
  for(const q of candidates){
    if(settled()||!p.isValid)return builtAhead;
    if(isVisible(q.x,q.z))continue;
    const key=q.x+','+q.z;
    if(generated.has(key))continue;
    core();
    const job=cooperative(q.x,q.z);
    while(!settled()&&p.isValid){
      const end=time()+8;
      while(time()<end&&!settled()){
        const part=job.next();
        if(part.done){
          if(generated.size>=48){
            const oldest=generated.keys().next().value;
            generated.delete(oldest);queuedData.delete(oldest);
          }
          generated.set(key,part.value);
          builtAhead++;
          break;
        }
      }
      if(generated.has(key))break;
      await wait();
    }
    if(!generated.has(key))job.return?.();
  }
  return builtAhead;
}
async function arrivalLens(d,x,z,held,plan){
  const manager=world.tickingAreaManager;
  if(!manager)return;
  // The arrival yaw is 30 degrees: cover the unobstructed forward arc outside the base square.
  const strips=completeOuterRing?[[-8,-8,8,-8],[-8,8,8,8],[-8,-7,-8,7],[8,-7,8,7]]:[[-8,8,1,10],[-11,3,-8,7]];
  const before=plan.length;
  for(const [x0,z0,x1,z1] of strips){
    const options={dimension:d,from:point(x+x0,z+z0,0,64,0),to:point(x+x1,z+z1,15,64,15)};
    if(!manager.hasCapacity(options))break;
    const id='grlive:arrive_outer_'+held.length;
    let timer,expired=false;
    const remove=()=>{try{if(manager.hasTickingArea(id))manager.removeTickingArea(id);}catch{}};
    try{
      const pending=manager.createTickingArea(id,options).then(()=>{if(expired)remove();});
      const timeout=new Promise((_,reject)=>{timer=system.runTimeout(()=>reject(Error('Outer arrival area timed out')),120);});
      await Promise.race([pending,timeout]);
      held.push(remove);
      for(let dx=x0;dx<=x1;dx++)for(let dz=z0;dz<=z1;dz++)plan.push({x:x+dx,z:z+dz,intent:'surface'});
    }catch(e){
      expired=true;
      remove();
      log('Optional outer arrival skipped: '+e);
      break;
    }finally{
      if(timer!==undefined)system.clearRun(timer);
    }
  }
  if(completeOuterRing&&held.length!==strips.length){
    for(const release of held)release();
    held.length=0;
    plan.length=before;
  }
}
async function revealWithTerrain(d,p,center,arrive,progress){
  const began=system.currentTick, {x,z}=center;
  let builtAhead=0;
  const held=[];
  try{return await holdStartArea(d,center,async(radius)=>{
    const plan=near(x,z,0,0,radius).map(q=>({
      ...q,intent:Math.max(Math.abs(q.x-x),Math.abs(q.z-z))<=2?'full':'surface'
    }));
    if((extendFirstView||completeOuterRing)&&radius===7)await arrivalLens(d,x,z,held,plan);
    const needs=q=>q.intent==='full'?!done(q.x,q.z):!isVisible(q.x,q.z);
    const start=system.currentTick;
    let budget=WARM_BUDGET, lastProgress=start, ready=-1, pending=plan;
    const target=plan.length;
    while(pending.some(needs)){
      const tick=system.currentTick;
      if(!p.isValid||p.dimension.id!=='minecraft:overworld'){abandonActive();return false;}
      if(tick%8===0){
        if(compactArrivalQueue)pending=pending.filter(needs);
        const count=target-(compactArrivalQueue?pending.length:pending.filter(needs).length);
        if(count>ready){ready=count;lastProgress=tick;}
        progress(ready,target);
      }
      if(tick-lastProgress>240){abandonActive();throw Error('Arrival terrain stopped making progress. Staying in the staging world.');}
      if(adaptiveArrivalBudget&&system.currentTick%4===0){
        budget=smoothTick>60?Math.max(6,budget-4):smoothTick>53?Math.max(8,budget-2):Math.min(28,budget+2);
      }
      if(pending.length)step(d,pending,budget);
      await wait();
    }
    const entry=scanLanding(d,x,z,0)??oceanLanding(d,center);
    if(!entry||!near(x,z,0,0,1).every(q=>done(q.x,q.z)))throw Error('Arrival ground is not ready');
    return await arrive(entry,{guarded:true,ready:plan.length,target:plan.length,ticks:system.currentTick-began,radius,adaptiveArrivalBudget,slicedPopulationSources,cachedVeinGeometry,compactArrivalQueue,overlapArrivalCompute,builtAhead,extendFirstView,completeOuterRing,budget,smoothTick,peakPlanStep,maxChunkCount:world.tickingAreaManager?.maxChunkCount});
  },arrivalRadius,4,overlapArrivalCompute?async settled=>{builtAhead=await warmDataDuringReservation(p,x,z,settled);}:undefined);
  }finally{for(const release of held)release();}
}
async function enter(p,input,fresh=false) {
  if(!p.isValid||p.dimension.id===ID||bootstrap)return;
  const seed=selectSeed(input||savedSeed()||worldSeed());
  const d=world.getDimension(ID);
  const from={...p.location,dimension:p.dimension.id};
  let showing=false, timer, refresh;
  let progressLabel='Preparing spawn';
  const renderProgress=()=>{
    if(p.isValid&&p.dimension.id===from.dimension){
      try{p.onScreenDisplay.setActionBar(WAIT_TEXT+' §7'+progressLabel);}catch{}
    }
  };
  const begin=()=>{
    if(showing||!p.isValid||p.dimension.id!==from.dimension)return;
    showing=true;
    renderProgress();
    refresh=system.runInterval(renderProgress,10);
    try{p.onScreenDisplay.setTitle('Goldenrock',{subtitle:WAIT_TEXT,fadeInDuration:0,stayDuration:1800,fadeOutDuration:0});}catch{}
  };
  bootstrap=true;
  try {
    if(seed===GARGAMEL||typeof world.getDynamicProperty(AUTO)==='string')timer=system.runTimeout(begin,24);
    else begin();
    const center=await chooseStartChunk(seed);
    const arrive=async(landing,warm)=>{
      if(!p.isValid||p.dimension.id!==from.dimension)return false;
      progressLabel='Entering Beta';
      if(showing)renderProgress();
      p.setDynamicProperty(RETURN,JSON.stringify(from));
      if(warm.guarded){
        try{p.camera.fade({fadeColor:{red:0,green:0,blue:0},fadeTime:{fadeInTime:.2,holdTime:1.8,fadeOutTime:.25}});}catch{}
        for(let tick=0;tick<4;tick++)await wait();
        if(!p.isValid||p.dimension.id!==from.dimension)return false;
      }
      p.teleport(landing,{dimension:d,rotation:{x:5,y:30}});
      anchors.set(p.id,{safe:landing,last:landing});
      p.setDynamicProperty(ARRIVED,true);
      log('PLAYER ARRIVED '+JSON.stringify({seed,...warm,landing}));
      for(let tick=0;tick<(warm.guarded?36:2);tick++)await wait();
      return true;
    };
    if(guardedReveal&&startupSkylineEnabled&&seed!==GARGAMEL&&(fresh||typeof world.getDynamicProperty(AUTO)==='string')){
      await revealWithTerrain(d,p,center,arrive,(ready,total)=>{
        progressLabel='Landscape '+ready+' / '+total+' chunks';
        if(showing)renderProgress();
      });
      return;
    }
    if(startupSkylineEnabled&&fresh&&seed!==GARGAMEL){
      try{
        const joined=await frontWarmProbe(d,center,true,arrive,(core,front)=>{
          progressLabel='Spawn '+core+'/25 · Horizon '+Math.min(13,front)+'/13';
          if(showing)renderProgress();
        });
        if(joined||!p.isValid||p.dimension.id!==from.dimension)return;
      }catch(e){
        log('Skyline startup falling back: '+e);
        if(!p.isValid||p.dimension.id!==from.dimension)return;
      }
    }
    await holdStartArea(d,center,async(radius)=>{
      const {x,z}=center;
      const warm=await warmLanding(d,center,radius,(count,total)=>{
        progressLabel=count+' / '+total+' chunks';
        if(showing)renderProgress();
      });
      const landing=(x===0&&z===0?landingForSeed(d,seed):scanLanding(d,x,z))??oceanLanding(d,center);
      if(!landing)throw Error('No safe Beta landing was found.');
      await arrive(landing,warm);
    },START_RADIUS);
  } finally {
    if(timer!==undefined)system.clearRun(timer);
    if(refresh!==undefined)system.clearRun(refresh);
    if(showing&&p.isValid){
      try{p.onScreenDisplay.setActionBar(' ');}catch{}
      try{p.onScreenDisplay.setTitle('',{fadeInDuration:0,stayDuration:0,fadeOutDuration:0});}catch{}
    }
    bootstrap=false;
  }
}
function exit(p) {
  if(p.dimension.id!==ID)return;
  const saved=p.getDynamicProperty(RETURN);
  if(typeof saved==='string') {
    const {x,y,z,dimension}=JSON.parse(saved);
    p.teleport({x,y,z},{dimension:world.getDimension(dimension)});
  } else p.teleport(world.getDefaultSpawnLocation(),{dimension:world.getDimension('overworld')});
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
world.afterEvents.worldLoad.subscribe(()=>rememberStartMode());
world.afterEvents.playerSpawn.subscribe(e=>{
  if(!e.initialSpawn)return;
  system.run(async()=>{
    const p=e.player;
    if(!p.isValid||p.dimension.id!=='minecraft:overworld'||p.getDynamicProperty(ARRIVED)===true)return;
    try{
      for(let i=0;bootstrap&&p.isValid&&i<1200;i++)await wait();
      if(bootstrap||!p.isValid||p.dimension.id!=='minecraft:overworld')return;
      const starter=world.getDynamicProperty(AUTO), selected=savedSeed();
      if(typeof starter==='string')await enter(p,starter);
      else if(rememberStartMode()==='fresh')await enter(p,selected,true);
    }catch(error){log('Auto arrival failed '+error);say(p,'Beta terrain could not load. Rejoin to retry, or use /scriptevent ga:beta with cheats enabled.');}
  });
});
function announceBiome(p){
  if(p.dimension.id!==ID)return;
  const saved=savedSeed();
  const terrain=new BetaTerrain(BigInt(saved));
  const {x,z}=p.location,cx=coord(x),cz=coord(z),i=(Math.floor(x)-cx*16)*16+(Math.floor(z)-cz*16);
  const climate=terrain.climate(cx,cz);
  say(p,'Beta biome: '+betaBiome(climate.temperature[i],climate.humidity[i]));
}
async function populationProbe(){
  if(bootstrap)throw Error('Writer is busy.');
  bootstrap=true;
  try{
    const d=world.getDimension(ID), seed=savedSeed();
    await area(d,'grpop_probe','-32 64 -32 47 64 47',async()=>{
      const checks=near(0,0,0,0,2);
      for(let i=0;i<200&&!checks.every(p=>loaded(d,p.x,p.z));i++)await wait();
      if(!checks.every(p=>loaded(d,p.x,p.z)))throw Error('Population probe chunks not loaded.');
      const allowed=new Set([14,15,16,17,18,21,56,73,130,131,132,133,134,135]);
      const verified={}; let sample=0;
      for(const p of checks){
        const b=core()(p.x,p.z);
        for(let a=0;a<16;a++)for(let c=0;c<16;c++)for(let y=0;y<128;y++){
          const id=b[blockIndex(a,y,c)];
          if(!allowed.has(id))continue;
          if((verified[id]??0)>=36)continue;
          const actual=d.getBlock(point(p.x,p.z,a,y,c))?.typeId;
          if(actual!==(names[id].includes(':')?names[id]:'minecraft:'+names[id]))throw Error('Population type mismatch '+id+' at '+p.x+','+p.z+': '+actual);
          verified[id]=(verified[id]??0)+1; sample++;
        }
        await wait();
      }
      if(![14,15,16,17,18,21,56,73,134,135].every(k=>verified[k]>0))throw Error('Population sample missing a feature '+JSON.stringify(verified));
      log('POPULATION PASS '+JSON.stringify({seed,sample,verified}));
    });
  }finally {bootstrap=false;}
}
async function starterProbe(){
  if(bootstrap||savedSeed()!==undefined)throw Error('Starter probe needs a disposable blank world');
  bootstrap=true;
  try{
    selectSeed(GARGAMEL);
    const d=world.getDimension(ID), first=near(0,0,0,0,1), start=system.currentTick;
    await holdStartArea(d,{x:0,z:0},async()=>{
      await construct(d,first);
      await waitForSavedLanding(d);
      if(nativeBuilt!==9||!landingForSeed(d,GARGAMEL))throw Error('Bundled native starter did not load all nine chunks');
      log('STARTER PASS '+JSON.stringify({nativeBuilt,ticks:system.currentTick-start}));
    });
  }finally{bootstrap=false;}
}
async function warmProbe(input){
  if(bootstrap||savedSeed()!==undefined)throw Error('Warm probe needs a new test world');
  bootstrap=true;
  try{
    const [first,second]=input.trim().split(/\s+/,2), skyline=first==='skyline', balanced=first==='balanced', front=first==='front'||balanced;
    const seed=selectSeed((skyline||front?second:first)||'918247736932172523');
    const d=world.getDimension(ID), center=await chooseStartChunk(seed);
    if(front){
      log('WARM PASS '+JSON.stringify({seed,front,balanced,...await frontWarmProbe(d,center,balanced)}));
      return;
    }
    const start=system.currentTick, footprint=startupFootprint(center.x,center.z);
    let at430;
    await holdStartArea(d,center,async(radius)=>{
      const stats=skyline?await skylineWarmProbe(d,center,radius):await warmLanding(d,center,radius,undefined,
        elapsed=>{at430=startupSample(footprint,elapsed);});
      if(!near(center.x,center.z,0,0,1).every(p=>done(p.x,p.z)))throw Error('Arrival core incomplete');
      if(seed===GARGAMEL&&(stats.ready!==49||nativeBuilt!==49))throw Error('Gargamel did not finish the bundled 7x7 area');
      const landing=(seed===GARGAMEL?landingForSeed(d,seed):scanLanding(d,center.x,center.z))??oceanLanding(d,center);
      if(!landing)throw Error('Warm test did not find safe ground');
      log('WARM PASS '+JSON.stringify({seed,landing,skyline,radius,...stats,at430,final:startupSample(footprint,system.currentTick-start),allTicks:system.currentTick-start,nativeBuilt}));
    },skyline?4:START_RADIUS);
  }finally{bootstrap=false;}
}
async function writerBench(mode){
  if(bootstrap||savedSeed()!==undefined)throw Error('Writer test needs a new test world');
  bootstrap=true;
  strictWriter=true;
  const previous=writerMode, previousUniform=uniformDensityCells, previousAxis=hoistedNoiseAxis;
  writerMode=mode.endsWith('reused')?'reused':mode.endsWith('structure')?'structure':mode.endsWith('slabs')?'slabs':'volumes';
  useCache=mode.startsWith('cached-');
  uniformDensityCells=mode.includes('-uniform-');
  hoistedNoiseAxis=mode.includes('-axis-');
  const previousVeins=fastVeins;
  fastVeins=mode.includes('-vein-');
  try{
    const seed=selectSeed('918247736932172523');
    const d=world.getDimension(ID);
    await holdStartArea(d,{x:1,z:1},async()=>{
      const start=system.currentTick;
      const targets=near(1,1,0,0,1);
      await construct(d,targets,900,8);
      const ticks=system.currentTick-start;
      const expected=core()(1,1);
      let checked=0;
      for(let x=0;x<16;x++){
        for(let z=0;z<16;z++)for(let y=0;y<128;y+=2){
          const id=expected[blockIndex(x,y,z)];
          if(![0,1,2,3,7,14,15,16,21,24,56,73,134,135].includes(id))continue;
          const want=names[id]??'air';
          const actual=d.getBlock(point(1,1,x,y,z))?.typeId;
          if(id===0&&actual?.match(/:(?:flowing_)?(?:water|lava)$/))continue;
          if(actual!==(want.includes(':')?want:'minecraft:'+want))throw Error('Writer parity failure: '+[x,y,z,want,actual].join(' '));
          checked++;
        }
        await wait();
      }
      log('WRITER BENCH '+JSON.stringify({mode,seed,ticks,chunks:targets.length,checked}));
    });
  }catch(e){
    if(writerMode==='volumes')throw e;
    log('WRITER BENCH '+JSON.stringify({mode,error:String(e)}));
  }finally{abandonActive();clearReusableTile();writerMode=previous;strictWriter=false;useCache=true;uniformDensityCells=previousUniform;hoistedNoiseAxis=previousAxis;fastVeins=previousVeins;bootstrap=false;}
}
async function mountainProbe(mode){
  if(bootstrap||savedSeed()!==undefined)throw Error('Mountain test must use a new test world');
  const previous=writerMode;
  writerMode=mode==='faces'?'faces':'phased';
  const layer=mode==='faces'?'faces':'surface';
  strictWriter=true;
  bootstrap=true;
  try{
    selectSeed(GARGAMEL);
    const d=world.getDimension(ID), target={x:4,z:-3};
    await holdStartArea(d,target,async()=>{
      const start=system.currentTick;
      const want=core()(target.x,target.z);
      while(!surfaceDone(target.x,target.z,layer)){
        if(system.currentTick-start>400)throw Error('Mountain upper band timed out');
        step(d,[{...target,intent:'surface'}],WARM_BUDGET);
        await wait();
      }
      if(done(target.x,target.z)||savedFloor(d,target.x,target.z))throw Error('Exposed mountain prematurely marked walkable');
      let peak=0,upperChecked=0,omitted=0;
      const hidden=layer==='faces'?hiddenRock(want):undefined;
      const checkUpper=(after)=>{
        for(let x=0;x<16;x+=2)for(let z=0;z<16;z+=2)for(let y=80;y<128;y++){
          const i=blockIndex(x,y,z), id=want[i];
          if(![1,2,3,14,15,16].includes(id))continue;
          if(!after&&hidden?.[i]){
            if(d.getBlock(point(target.x,target.z,x,y,z))?.typeId!=='minecraft:air')throw Error('Hidden rock was not deferred');
            omitted++;
            continue;
          }
          if(d.getBlock(point(target.x,target.z,x,y,z))?.typeId!=='minecraft:'+names[id])throw Error('Mountain face mismatch at '+[x,y,z]);
          peak=Math.max(peak,y);
          upperChecked++;
        }
      };
      checkUpper(false);
      if(layer==='faces'&&omitted===0)throw Error('No mountain interior deferred');
      if(peak<110)throw Error('No tall terrain in the mountain test');
      const visibleTicks=system.currentTick-start;
      await construct(d,[target],400,WARM_BUDGET);
      if(!done(target.x,target.z)||!savedFloor(d,target.x,target.z))throw Error('Mountain failed to finish underground');
      checkUpper(true);
      let lowerChecked=0;
      for(let x=0;x<16;x+=2)for(let z=0;z<16;z+=2)for(let y=0;y<40;y+=2){
        const id=want[blockIndex(x,y,z)];
        if(![1,2,3,7,14,15,16,21,24,56,73,134,135].includes(id))continue;
        const kind=names[id], expected=kind.includes(':')?kind:'minecraft:'+kind;
        if(d.getBlock(point(target.x,target.z,x,y,z))?.typeId!==expected)throw Error('Mountain underground mismatch at '+[x,y,z]);
        lowerChecked++;
      }
      log('MOUNTAIN PASS '+JSON.stringify({mode:layer,peak,upperChecked,omitted,lowerChecked,visibleTicks,totalTicks:system.currentTick-start}));
    });
  }finally{abandonActive();clearReusableTile();generated.clear();writerMode=previous;strictWriter=false;bootstrap=false;}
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
  const now=time();
  if(lastTickAt!==undefined)smoothTick=.93*smoothTick+.07*Math.min(200,now-lastTickAt);
  lastTickAt=now;
  if(bootstrap||typeof savedSeed()!=='string')return;
  const d=world.getDimension(ID),queue=view(d);
  if(queue.length) {
    const budget=smoothTick>65?5:smoothTick>54?8:12;
    try{
      const deadline=time()+budget;
      step(d,queue,budget);
      if(!active)prepareFuture(d,queue,deadline);
    }
    catch(e){log('Tick error '+e);}
  }
},1);
system.afterEvents.scriptEventReceive.subscribe(e=>{
  if(!e.id.startsWith('grlive:')&&!['ga:beta','ga:beta_return','ga:beta_biome'].includes(e.id))return;
  const p=e.sourceEntity?.typeId==='minecraft:player'?e.sourceEntity:undefined;
  system.run(async()=>{
    try {
      if(p&&['grlive:enter','ga:beta'].includes(e.id)) await enter(p,e.message.trim());
      else if(p&&['grlive:exit','ga:beta_return'].includes(e.id)) exit(p);
      else if(p&&['grlive:biome','ga:beta_biome'].includes(e.id)) announceBiome(p);
      else if(!e.sourceEntity&&e.id==='grlive:populationprobe') await populationProbe();
      else if(!e.sourceEntity&&e.id==='grlive:probe')await probe(e.message);
      else if(!e.sourceEntity&&e.id==='grlive:nether')await nether();
      else if(!e.sourceEntity&&e.id==='grlive:starterprobe')await starterProbe();
      else if(!e.sourceEntity&&e.id==='grlive:warmprobe')await warmProbe(e.message);
      else if(!e.sourceEntity&&e.id==='grlive:mountainprobe')await mountainProbe(e.message.trim());
      else if(!e.sourceEntity&&e.id==='grlive:writerbench')await writerBench(e.message.trim());
      else if(!e.sourceEntity&&e.id==='grlive:walkprobe')await walkProbe(e.message);
      else if(!e.sourceEntity&&e.id==='grlive:prefill')await prefill(e.message);
      else if(!e.sourceEntity&&e.id==='grlive:arrivalprobe')await arrivalProbe();
    }catch(e){log('ERROR '+e+' '+e.stack);say(p,String(e));}
  });
});
system.run(()=>log('LOADED'));
