// Disposable GameTest fixture. Appended to a copied behavior pack only.
import { Direction, ItemStack, GameMode } from '@minecraft/server';
import { prepareNetherArea, findDryFrame, netherChunkArea } from './nether-write.js';

import { BETA_NETHER, portalDestinationHint } from './portal-routing.js';
import { createPortalStore } from './world-portal-store.js';

const TEST_NETHER = BETA_NETHER;
const portalStore = createPortalStore(world,'grprobe:nether_links');
const PORTAL = 'goldenrock:probe_portal';
const DWELL_TICKS = 20;
const SOURCES = [{ x:-129,y:81,z:137 },{ x:257,y:81,z:249 }];
const relative = (p, dx=0, dy=0, dz=0) => ({x:p.x+dx,y:p.y+dy,z:p.z+dz});
const sameBlock = (a,b) => a.x===b.x&&a.y===b.y&&a.z===b.z;
const stand = p => relative(p,.5,0,1.5);
const inside = p => relative(p,.5,0,.5);
const hintFor = p => portalDestinationHint(asFrame(ID,p)).near;
const blockAt = (d,p) => d.getBlock(p)?.typeId;
const writeAt = (d,p,id) => d.getBlock(p).setType(id);
const isBedrock = (d,p) => blockAt(d,p)==='minecraft:bedrock';

function frameCells(origin, visit) {
  for(let dx=-1;dx<=2;dx++)for(let dy=-1;dy<=3;dy++){
    const edge=dx===-1||dx===2||dy===-1||dy===3;
    if(visit(relative(origin,dx,dy),edge)===false)return false;
  }
  return true;
}
function hasFrame(d,origin,interior) {
  return frameCells(origin,(p,edge)=>blockAt(d,p)===(edge?'minecraft:obsidian':interior));
}
function buildFrame(d,origin,light) {
  frameCells(origin,(p,edge)=>{
    if(edge)writeAt(d,p,'minecraft:obsidian');
    else if(light)writeAt(d,p,PORTAL);
  });
}

let fixture;
world.beforeEvents.playerInteractWithBlock.subscribe(event=>{
  const trip=fixture;
  if(!trip||event.player.id!==trip.player.id||event.player.dimension.id!==ID||
     event.itemStack?.typeId!=='minecraft:flint_and_steel'||event.blockFace!==Direction.Up||
     !sameBlock(event.block.location,relative(trip.source,0,-1)))return;
  if(!hasFrame(event.player.dimension,trip.source,'minecraft:air'))return;
  event.cancel=true;
  trip.cancelled++;
  system.run(()=>{
    if(!trip.player.isValid||trip.player.dimension.id!==ID||
       !hasFrame(trip.player.dimension,trip.source,'minecraft:air'))return;
    buildFrame(trip.player.dimension,trip.source,true);
  });
});

async function reserve(manager,d,box,ticket) {
  const release=()=>{ if(manager.hasTickingArea(ticket))manager.removeTickingArea(ticket); };
  let timer;
  try {
    await Promise.race([
      manager.createTickingArea(ticket,{dimension:d,from:box.from,to:box.to}),
      new Promise((_,reject)=>{timer=system.runTimeout(()=>reject(Error('Ticket failed: '+ticket)),400);}),
    ]);
    return release;
  } catch(error) {
    release();
    throw error;
  } finally {
    if(timer!==undefined)system.clearRun(timer);
  }
}
async function dwell(player,d,origin,ticks){
  for(let i=0;i<ticks;i++){
    const p=player.location;
    const cell={x:Math.floor(p.x),y:Math.floor(p.y),z:Math.floor(p.z)};
    if(player.dimension.id!==d.id||!sameBlock(cell,origin)||blockAt(d,cell)!==PORTAL)
      throw Error('Player left the portal during dwell');
    await wait();
  }
}
async function activate(test,p,beta,origin){
  p.teleport(inside(origin),{dimension:beta,rotation:{x:89,y:0}});
  for(let i=0;i<4;i++)await wait();
  p.selectedSlotIndex=0;
  p.getComponent('minecraft:inventory').container.setItem(0,new ItemStack('minecraft:flint_and_steel'));
  const floor=test.relativeBlockLocation(relative(origin,0,-1));
  p.useItemInSlotOnBlock(0,floor,Direction.Up,{x:.5,y:1,z:.5});
  for(let i=0;i<12;i++){
    if(hasFrame(beta,origin,PORTAL))return;
    await wait();
  }
  throw Error('Real Flint & Steel interaction did not light the Beta portal');
}
function safeEntry(d,frame) {
  const below=blockAt(d,relative(frame,0,-1,1));
  return !!below&&below!=='minecraft:air'&&!below.includes('lava')&&
    blockAt(d,relative(frame,0,0,1))==='minecraft:air'&&blockAt(d,relative(frame,0,1,1))==='minecraft:air';
}

async function travel(test,p,seed,source,expectedHint,ordinal){
  const beta=world.getDimension(ID), nether=world.getDimension(TEST_NETHER), manager=world.tickingAreaManager;
  const releases=[];
  const scaled=hintFor(source);
  if(!sameBlock(scaled,expectedHint))throw Error('Signed X/Z hint differs from explicit 8:1 case');
  const run={player:p, source, cancelled:0};
  fixture=run;
  try{
    releases.push(await reserve(manager,beta,
      {from:relative(source,-4,-2,-4),to:relative(source,4,4,4)},'grprobe:beta_'+ordinal));
    // Source fixture only: the portal test starts on a clearly labelled pad.
    // The Nether destination is generated from the real seed, not from a pad.
    for(let x=-2;x<=3;x++)for(let z=-2;z<=3;z++)
      writeAt(beta,relative(source,x,-1,z),'minecraft:stone');
    buildFrame(beta,source,false);
    await activate(test,p,beta,source);
    if(run.cancelled!==1)throw Error('Expected precisely one genuine ignition event');
    await dwell(p,beta,source,DWELL_TICKS);
    releases.push(await reserve(manager,nether,netherChunkArea(scaled),'grprobe:nether_'+ordinal));
    if(isBedrock(nether,{x:scaled.x,y:127,z:scaled.z}))throw Error('Destination was prebuilt');
    const area=await prepareNetherArea(nether,seed,scaled);
    const target=findDryFrame(nether,area,scaled);
    const naturalFloor=blockAt(nether,relative(target,0,-1,1));
    buildFrame(nether,target,true);
    if(!safeEntry(nether,target))throw Error('Generated Nether portal has no safe standing spot');
    portalStore.connect(asFrame(ID,source),asFrame(TEST_NETHER,target));
    if(!p.tryTeleport(stand(target),{dimension:nether,checkForBlocks:true})||p.dimension.id!==nether.id)
      throw Error('Native Nether teleport rejected generated landing');
    const there={...p.location};
    for(let i=0;i<25;i++){
      await wait();
      if(p.dimension.id!==nether.id)throw Error('Unexpected portal bounce after arrival');
    }
    p.teleport(inside(target),{dimension:nether});
    await dwell(p,nether,target,DWELL_TICKS);
    if(!hasFrame(beta,source,PORTAL)||!safeEntry(beta,source)||
       !p.tryTeleport(stand(source),{dimension:beta,checkForBlocks:true})||p.dimension.id!==beta.id)
      throw Error('Return did not reach its original Beta frame');
    const back={...p.location};
    if(!sameBlock(back,stand(source)))throw Error('Return did not land next to the original frame');
    log('SEEDED NETHER TRIP PASS '+JSON.stringify({seed:String(seed), source, scaled, target, there, back, naturalFloor,
      sourceFixturePad:true, netherFixturePad:false, chunks:area.chunks, carved:area.carved, native:area.native,
      solids:area.solidsWritten, fluids:area.fluidsWritten, buildTicks:area.elapsed}));
  }finally{
    fixture=undefined;
    if(p.isValid)p.teleport({x:0,y:151,z:0},{dimension:world.getDimension('overworld')});
    for(const release of releases.reverse())release();
  }
}

async function integrationMain(test){
  world.setDynamicProperty(START_MODE,'manual');
  const selected=selectSeed(worldSeed());
  if(selected!=='1024')throw Error('Disposable fixture did not load its configured world seed: '+selected);
  const p=test.spawnSimulatedPlayer({x:0,y:1,z:0},'SeededNetherTester',GameMode.Survival);
  // Do not let the normal Overworld streamer overwrite a disposable source frame.
  bootstrap=true;
  try{
    await travel(test,p,BigInt(selected),SOURCES[0],{x:-17,y:81,z:17},0);
    await travel(test,p,BigInt(selected),SOURCES[1],{x:32,y:81,z:31},1);
  }finally{
    bootstrap=false;
  }
  log('SEEDED NETHER INTEGRATION PASS both signed cases used generated Nether and original frame returns');
}
register('grwalk','nether_integration',test=>{
  void integrationMain(test).then(()=>test.succeed(),error=>{
    log('ERROR NETHER INTEGRATION '+error+' '+error.stack);
    test.fail(String(error));
  });
}).structureName('grwalk:marker').maxTicks(3200);

// New server process and new player identity; no in-memory prior fixture state.
async function replayPersistedTrip(player, origin, ordinal, beforeRelease = () => {}) {
  const source=asFrame(ID,origin);
  const target=portalStore.lookup(source);
  if(!target||target.dimension!==TEST_NETHER)throw Error('Saved destination is missing after server reboot');
  const beta=world.getDimension(ID), nether=world.getDimension(TEST_NETHER), manager=world.tickingAreaManager;
  const releases=[];
  try{
    releases.push(await reserve(manager,beta,frameBox(origin),'grprobe:replay_beta_'+ordinal));
    releases.push(await reserve(manager,nether,frameBox(target.origin),'grprobe:replay_nether_'+ordinal));
    if(frameStatus(source)!=='valid'||frameStatus(target)!=='valid')throw Error('A saved frame is missing');
    if(!isBedrock(nether,{x:target.origin.x,y:127,z:target.origin.z}))throw Error('Saved Nether roof was not loaded');
    player.teleport(inside(origin),{dimension:beta});
    const there=await crossPersisted(player,source);
    if(!sameBlock(there.origin,target.origin))throw Error('Reopened trip did not reuse its persisted Nether frame');
    player.teleport(inside(there.origin),{dimension:nether});
    const back=await crossPersisted(player,there);
    if(!sameBlock(back.origin,origin)||!sameBlock(player.location,stand(origin))) {
      throw Error('Reopened round trip did not reach its original Beta frame');
    }
    log('PERSISTED NETHER TRIP PASS '+JSON.stringify({player:player.name, source, target, back}));
    beforeRelease(source,target);
  }finally{
    stepOut(player);
    for(const release of releases.reverse())release();
  }
}

function asFrame(dimension,origin){return {dimension,origin,axis:'x'};}
function frameBox(origin){return {from:relative(origin,-4,-2,-4),to:relative(origin,4,4,4)};}
function stepOut(player) {
  if(player.isValid)player.teleport({x:0,y:151,z:0},{dimension:world.getDimension('overworld')});
}

function frameStatus(frame){
  let status='valid';
  try {
    const d=world.getDimension(frame.dimension);
    frameCells(frame.origin,(p,edge)=>{
      const block=blockAt(d,p);
      if(block===undefined){status='unavailable';return false;}
      if(block!==(edge?'minecraft:obsidian':PORTAL))status='broken';
    });
  } catch {
    return 'unavailable';
  }
  return status;
}
async function crossPersisted(player,source){
  await dwell(player,world.getDimension(source.dimension),source.origin,DWELL_TICKS);
  const link=portalStore.inspect(source,frameStatus);
  if(link.kind!=='ready')throw Error('Saved link not available: '+link.kind);
  const target=link.frame, worldTarget=world.getDimension(target.dimension);
  if(!safeEntry(worldTarget,target.origin)||
      !player.tryTeleport(stand(target.origin),{dimension:worldTarget,checkForBlocks:true})||
      player.dimension.id!==target.dimension){
    throw Error('Could not use the verified persisted link');
  }
  return target;
}

async function rebootMain(test){
  const player=test.spawnSimulatedPlayer({x:0,y:1,z:0},'SeededNetherReopen',GameMode.Survival);
  bootstrap=true;
  try {
    const a=asFrame(ID,SOURCES[0]), c=asFrame(ID,SOURCES[1]);
    const b=portalStore.lookup(a), d=portalStore.lookup(c);
    const retained=portalStore.inspect(a,()=> 'unavailable');
    if(retained.kind!=='unavailable'||!portalStore.lookup(a))throw Error('An unobserved endpoint was removed');
    await replayPersistedTrip(player,SOURCES[0],0,(source,target)=>{
      // Break the first frame while both its real tickets are still held.
      const nether=world.getDimension(TEST_NETHER);
      if(frameStatus(target)!=='valid')throw Error('Cannot break a frame that was not loaded');
      writeAt(nether,relative(target.origin,-1,1),'minecraft:air');
      const result=portalStore.inspect(source,frameStatus);
      if(result.kind!=='broken'||portalStore.lookup(a)||portalStore.lookup(b))
        throw Error('Loaded broken frame was not unlinked in both directions');
      if(!sameBlock(portalStore.lookup(c).origin,d.origin)||
          !sameBlock(portalStore.lookup(d).origin,c.origin))throw Error('An unrelated link changed');
    });
    await replayPersistedTrip(player,SOURCES[1],1);
  } finally {
    bootstrap=false;
    stepOut(player);
  }
  log('PORTAL LINKS REOPEN PASS two signed pairs, original returns, and isolated broken-pair removal');
}

function checkRemovalAfterRestart(){
  const removed=asFrame(ID,SOURCES[0]), retained=asFrame(ID,SOURCES[1]), other=portalStore.lookup(retained);
  if(portalStore.lookup(removed)||!other||!sameBlock(portalStore.lookup(other).origin,retained.origin))
    throw Error('Reciprocal removal did not survive the second restart');
  log('PORTAL LINKS REMOVAL REOPEN PASS');
}

function registerPersistenceTest(name,work){
  register('grwalk',name,test=>{
    Promise.resolve().then(()=>work(test)).then(()=>test.succeed(),error=>{
      log('ERROR NETHER PERSISTENCE '+error+' '+error.stack);
      test.fail(String(error));
    });
  }).structureName('grwalk:marker').maxTicks(1000);
}
registerPersistenceTest('nether_reopen',rebootMain);
registerPersistenceTest('nether_reopen_removal',checkRemovalAfterRestart);
