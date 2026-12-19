// Disposable server proof appended to a private copy of terrain/runtime.js.
// No shipping inputs or production terrain are changed by this probe.
import {Direction, ItemStack, GameMode} from '@minecraft/server';

const probeNether = 'goldenrock:probe_nether';
const probePlane = 'goldenrock:probe_portal';
const probeOrigin = {x:-129,y:81,z:137};
const probeScale = p => ({x:Math.floor(p.x/8),y:p.y,z:Math.floor(p.z/8)});
const probeDelay = async ticks => { for(let i=0;i<ticks;i++) await wait(); };
const probePos = (p,dx=0,dy=0,dz=0) => ({x:p.x+dx,y:p.y+dy,z:p.z+dz});
const probeStand = p => probePos(p,.5,0,1.5);
const probeInside = p => probePos(p,.5,0,.5);
const probeSet = (d,p,type) => d.getBlock(p).setType(type);

function probeFrame(d,p) {
  for(let dx=-2;dx<=3;dx++)for(let dz=-2;dz<=2;dz++)
    probeSet(d,probePos(p,dx,-1,dz),'minecraft:stone');
  for(let dx=-1;dx<=2;dx++)for(let dy=-1;dy<=3;dy++){
    if(dx===-1||dx===2||dy===-1||dy===3)probeSet(d,probePos(p,dx,dy),'minecraft:obsidian');
  }
}
function probeValidFrame(d,p,interior) {
  for(let dx=-1;dx<=2;dx++)for(let dy=-1;dy<=3;dy++){
    const edge=dx===-1||dx===2||dy===-1||dy===3;
    if(d.getBlock(probePos(p,dx,dy))?.typeId!==(edge?'minecraft:obsidian':interior))return false;
  }
  return true;
}
function probeFill(d,p) {
  for(let dx=0;dx<2;dx++)for(let dy=0;dy<3;dy++)probeSet(d,probePos(p,dx,dy),probePlane);
}
const probeEqual = (a,b) => a.x===b.x&&a.y===b.y&&a.z===b.z;
let probeFixture;
world.beforeEvents.playerInteractWithBlock.subscribe(e=>{
  const f=probeFixture;
  if(!f||e.player.id!==f.player.id)return;
  f.interactions.push({dimension:e.player.dimension.id,block:e.block.location,face:e.blockFace,
    item:e.itemStack?.typeId,cancelled:e.cancel});
  if(e.player.dimension.id!==ID||
     e.itemStack?.typeId!=='minecraft:flint_and_steel' || e.blockFace!==Direction.Up ||
     !probeEqual(e.block.location,probePos(probeOrigin,0,-1)))return;
  f.observed++;
  const d=e.player.dimension;
  if(!probeValidFrame(d,probeOrigin,'minecraft:air'))return;
  e.cancel=true;
  system.run(()=>{
    if(!f.player.isValid||f.player.dimension.id!==ID||
       !probeValidFrame(d,probeOrigin,'minecraft:air'))return;
    probeFill(d,probeOrigin);
    f.customIgnitions++;
  });
});
world.afterEvents.playerDimensionChange.subscribe(e=>{
  const f=probeFixture;
  if(f&&e.player.id===f.player.id)f.changes.push([e.fromDimension.id,e.toDimension.id]);
});
function probeTickRoute(f) {
  const p=f.player,d=p.dimension;
  if(!p.isValid || ![ID,probeNether].includes(d.id))return;
  const cell={x:Math.floor(p.location.x),y:Math.floor(p.location.y),z:Math.floor(p.location.z)};
  if(d.getBlock(cell)?.typeId!==probePlane){f.dwell=0;return;}
  if(++f.dwell!==20)return;
  const a=d.id===ID;
  const target=a?f.target:probeOrigin;
  const end=world.getDimension(a?probeNether:ID);
  if(a&&!f.linked){
    probeFrame(end,target);
    probeFill(end,target);
    f.linked=true;
  }
  if(!probeValidFrame(end,target,probePlane))return;
  if(!p.tryTeleport(probeStand(target),{dimension:end,checkForBlocks:true}))
    throw Error('Safe scripted dimension transfer failed');
  f.routeMoves++;
  f.dwell=0;
}
async function probeMain(test) {
  world.setDynamicProperty(START_MODE,'manual');
  const overworld=world.getDimension('overworld'), beta=world.getDimension(ID), nether=world.getDimension(probeNether);
  const p=test.spawnSimulatedPlayer({x:0,y:1,z:0}, 'GoldenrockPortalProbe', GameMode.Survival);
  const mgr=world.tickingAreaManager;
  const ids=[];
  const reserve=async(d,origin,id)=>{
    await mgr.createTickingArea(id,{dimension:d,from:probePos(origin,-4,-2,-4),to:probePos(origin,4,4,4)});
    ids.push(id);
  };
  const f={player:p,target:probeScale(probeOrigin),observed:0,customIgnitions:0,routeMoves:0,dwell:0,changes:[],interactions:[],linked:false};
  probeFixture=f;
  const waitFor=async(condition,limit)=>{
    for(let t=0;t<limit;t++){
      if(condition())return true;
      await wait();
    }
    return condition();
  };
  const ignitionActions=[
    ['interact',()=>p.interact()],
    ['useItemInSlotOnBlock(world)',floor=>p.useItemInSlotOnBlock(0,floor,Direction.Up,{x:.5,y:1,z:.5})],
    ['useItemOnBlock(world)',floor=>p.useItemOnBlock(new ItemStack('minecraft:flint_and_steel'),floor,Direction.Up)],
    ['useItemInSlotOnBlock(relative)',floor=>p.useItemInSlotOnBlock(0,test.relativeBlockLocation(floor),Direction.Up)]
  ];
  const ignite=async(origin,dimension,condition)=>{
    p.teleport(probeInside(origin),{dimension,rotation:{x:89,y:0}});
    await probeDelay(5);
    p.selectedSlotIndex=0;
    p.getComponent('minecraft:inventory').container.setItem(0,new ItemStack('minecraft:flint_and_steel'));
    const reported=[];
    for(const [name,action] of ignitionActions){
      try{reported.push([name,action(probePos(origin,0,-1))]);}catch(err){reported.push([name,String(err)]);}
      if(await waitFor(condition,12))return {effective:name,reported};
      p.stopInteracting();
      p.stopUsingItem();
    }
    return {effective:null,reported};
  };
  try {
    if(!probeEqual(f.target,{x:-17,y:81,z:17}))throw Error('Signed X/Z ratio is wrong');
    // A vanilla ignition control invokes exactly the same simulated item-use API.
    const native={x:10,y:145,z:10};
    await reserve(overworld,native,'grprobe:portal_native');
    probeFrame(overworld,native);
    const vanillaUse=await ignite(native,overworld,()=>overworld.getBlock(native)?.typeId==='minecraft:portal');
    const nativeEvidence={action:vanillaUse,block:overworld.getBlock(native)?.typeId,events:f.interactions.slice()};
    if(f.observed!==0)throw Error('Native action was unexpectedly intercepted');
    log('NETHER PROOF NATIVE IGNITION '+JSON.stringify(nativeEvidence));

    await reserve(beta,probeOrigin,'grprobe:portal_beta');
    await reserve(nether,f.target,'grprobe:portal_nether');
    probeFrame(beta,probeOrigin);
    const scriptedUse=await ignite(probeOrigin,beta,()=>f.customIgnitions===1);
    if(!scriptedUse.effective)
      throw Error('Custom Flint & Steel did not enter a cancellable event: '+JSON.stringify(scriptedUse)+
        ', events='+JSON.stringify(f.interactions)+', inside='+beta.getBlock(probeOrigin)?.typeId);
    if(!vanillaUse.effective)throw Error('Native Flint & Steel comparator did not ignite the vanilla portal');
    if(f.observed!==1||!probeValidFrame(beta,probeOrigin,probePlane))
      throw Error('Expected exactly one cancellation and pass-through interior');
    log('NETHER PROOF CUSTOM IGNITION PASS '+JSON.stringify({action:scriptedUse,events:f.interactions}));
    const pulse=async ticks=>{for(let i=0;i<ticks;i++){probeTickRoute(f);await wait();}};
    p.teleport(probeInside(probeOrigin),{dimension:beta});
    await pulse(19);
    if(p.dimension.id!==ID||f.routeMoves!==0)throw Error('Dwell did not wait before travel');
    await pulse(1);
    if(p.dimension.id!==probeNether||f.routeMoves!==1||!probeValidFrame(nether,f.target,probePlane))
      throw Error('Custom portal did not build and arrive at the scaled target');
    if(Math.floor(p.location.x)!==f.target.x||Math.floor(p.location.y)!==f.target.y||
       Math.floor(p.location.z)!==f.target.z+1)
      throw Error('Landing did not match the expected scaled coordinates');
    await pulse(25);
    if(p.dimension.id!==probeNether||f.routeMoves!==1)throw Error('Uncommanded bounce');
    p.teleport(probeInside(f.target),{dimension:nether});
    await pulse(20);
    if(p.dimension.id!==ID||f.routeMoves!==2||Math.floor(p.location.x)!==probeOrigin.x)
      throw Error('Return did not reach the original portal');
    if(f.changes.some(v=>v.includes('minecraft:nether')))
      throw Error('The player visited the real Nether');
    if(!f.changes.some(([from,to])=>from===ID&&to===probeNether)||
       !f.changes.some(([from,to])=>from===probeNether&&to===ID))
      throw Error('Missing observed custom dimension transition');
    log('NETHER PORTAL PROOF PASS '+JSON.stringify({
      vanillaIgnition:true,customIgnitions:f.customIgnitions,origin:probeOrigin,target:f.target,
      routeMoves:f.routeMoves,changes:f.changes,originalReturn:true
    }));
  } finally {
    probeFixture=undefined;
    if(p.isValid)p.teleport(overworld.getDefaultSpawnLocation?.()??{x:0,y:150,z:0},{dimension:overworld});
    for(const id of ids)if(mgr.hasTickingArea(id))mgr.removeTickingArea(id);
  }
}
register('grwalk','nether_proof',test=>{
  void probeMain(test).then(()=>test.succeed(),error=>{
    log('ERROR NETHER PORTAL PROOF '+error);
    test.fail(String(error));
  });
}).structureName('grwalk:marker').maxTicks(1000);
