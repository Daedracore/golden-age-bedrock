// Disposable GameTest fixture. Appended to a copied behavior pack only.
import { Direction, ItemStack, GameMode } from '@minecraft/server';
import { prepareNetherArea, findDryFrame, netherChunkArea } from './nether-write.js';

const TEST_NETHER = 'goldenrock:probe_nether';
const ATMOS_BIOME='goldenrock:beta_nether_climate', ATMOS_TAG='goldenrock_beta_nether';
const biomeAt=(d,p)=>d.getBiome(p)?.id;
function atmosphereAt(d,p){
  const biome=biomeAt(d,p), sameCell=new BlockVolume(p,p);
  const tagged=d.containsBiomes(sameCell,{includeTags:[ATMOS_TAG]},true);
  let skyLight=null;
  if(typeof d.getSkyLightLevel==='function')skyLight=d.getSkyLightLevel(p);
  return {dimension:d.id,biome,tagged,skyLight,location:p};
}
function assertAtmosphere(d,p,expected){
  const data=atmosphereAt(d,p);
  if(data.tagged!==expected||(data.biome===ATMOS_BIOME)!==expected)
    throw Error('Nether-only biome scoping failed: '+JSON.stringify(data));
  log('NETHER ATMOSPHERE BIOME '+JSON.stringify(data));
  return data;
}
async function nativeAtmosphereControl(){
  const nether=world.getDimension('nether');
  const p={x:8,y:64,z:8};
  const release=await reserve(world.tickingAreaManager,nether,{from:p,to:p},'grprobe:atmos_control');
  try {assertAtmosphere(nether,p,false);}
  finally {release();}
}
async function coverDimensionSwitch(p){
  let fadeRequested=false;
  try{
    p.camera.fade({fadeColor:{red:0,green:0,blue:0},
      fadeTime:{fadeInTime:.2,holdTime:1.2,fadeOutTime:.25}});
    fadeRequested=true;
    for(let i=0;i<4;i++)await wait();
  }catch(e){log('NETHER ATMOSPHERE FADE unavailable '+e);}
  return fadeRequested;
}
const PORTAL = 'goldenrock:probe_portal';
const DWELL_TICKS = 20;
const SOURCES = [{ x:-129,y:81,z:137 },{ x:257,y:81,z:249 }];
const relative = (p, dx=0, dy=0, dz=0) => ({x:p.x+dx,y:p.y+dy,z:p.z+dz});
const sameBlock = (a,b) => a.x===b.x&&a.y===b.y&&a.z===b.z;
const stand = p => relative(p,.5,0,1.5);
const inside = p => relative(p,.5,0,.5);
const hintFor = p => ({ x:Math.floor(p.x/8), y:p.y, z:Math.floor(p.z/8) });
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
    assertAtmosphere(beta,source,false);
    const at=relative(target,0,0,1);
    const atmosphere=assertAtmosphere(nether,at,true);
    // This submits a short player-local black transition. Servers have no render acknowledgment.
    const fadeRequested=await coverDimensionSwitch(p);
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
      solids:area.solidsWritten, fluids:area.fluidsWritten, buildTicks:area.elapsed, atmosphere, fadeRequested}));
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
  const p0=p.location;
  assertAtmosphere(p.dimension,{x:Math.floor(p0.x),y:Math.floor(p0.y),z:Math.floor(p0.z)},false);
  await nativeAtmosphereControl();
  // Do not let the normal Overworld streamer overwrite a disposable source frame.
  bootstrap=true;
  try{
    await travel(test,p,BigInt(selected),SOURCES[0],{x:-17,y:81,z:17},0);
    await travel(test,p,BigInt(selected),SOURCES[1],{x:32,y:81,z:31},1);
  }finally{
    bootstrap=false;
  }
  log('SEEDED NETHER ATMOSPHERE PASS both generated trips have the namespaced Nether-only biome and tag; client visuals unverified');
}
register('grwalk','nether_integration',test=>{
  void integrationMain(test).then(()=>test.succeed(),error=>{
    log('ERROR NETHER INTEGRATION '+error+' '+error.stack);
    test.fail(String(error));
  });
}).structureName('grwalk:marker').maxTicks(3200);
