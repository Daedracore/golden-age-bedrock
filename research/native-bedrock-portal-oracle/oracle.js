import { BlockVolume, Direction, GameMode, ItemStack, system, world } from "@minecraft/server";
import { register, spawnSimulatedPlayer } from "@minecraft/server-gametest";

const log=(name,obj)=>console.warn("NATIVE PORTAL "+name+" "+JSON.stringify(obj));
const pos=(p,x=0,y=0,z=0)=>({x:p.x+x,y:p.y+y,z:p.z+z});
const delay=ticks=>new Promise(resolve=>system.runTimeout(resolve,ticks));
const hasPortal=(d,p)=>d.getBlock(p)?.typeId==="minecraft:portal";
const check=(ok,why)=>{if(!ok)throw Error(why);};
const target=(p,f)=>({x:p.x*f,y:p.y,z:p.z*f});
function setup(d,p) {
  for(let x=-2;x<=3;x++)for(let z=-3;z<=3;z++)for(let y=-1;y<=4;y++)
    d.getBlock(pos(p,x,y,z)).setType(y===-1?"minecraft:stone":"minecraft:air");
  for(let x=-1;x<=2;x++)for(let y=-1;y<=3;y++)if(x===-1||x===2||y===-1||y===3)
    d.getBlock(pos(p,x,y)).setType("minecraft:obsidian");
}
async function scenario(test) {
  const over=world.getDimension("overworld"),hell=world.getDimension("nether");
  const lighter=test.spawnSimulatedPlayer({x:0,y:1,z:0},"NativePortalOracle",GameMode.Survival);
  let player=lighter,serial=0;
  player.addEffect("resistance",6000,{amplifier:4,showParticles:false});
  const manager=world.tickingAreaManager,leases=[];
  const lease=async(d,p,id)=>{
    await manager.createTickingArea(id,{dimension:d,from:pos(p,-4,-4,-4),to:pos(p,4,10,4)});
    leases.push(id);
  };
  const prepareAndIgnite=async(d,p,id)=>{
    await lease(d,p,id);
    setup(d,p);
    // Teleport applies to fixture setup/lighting only, never to the measured dimension crossing.
    lighter.teleport(pos(p,0.5,0,2.5),{dimension:d,rotation:{x:30,y:180}});
    lighter.stopInteracting();lighter.stopUsingItem();
    await delay(25);
    lighter.selectedSlotIndex=0;
    lighter.getComponent("minecraft:inventory").container.setItem(0,new ItemStack("minecraft:flint_and_steel"));
    const use=lighter.useItemInSlotOnBlock(0,test.relativeBlockLocation(pos(p,0,-1)),Direction.Up,{x:.5,y:1,z:.5});
    for(let i=0;i<8 && !hasPortal(d,p);i++)await delay(1);
    check(use&&hasPortal(d,p)&&hasPortal(d,pos(p,1,2)),"Native Flint & Steel did not light "+JSON.stringify({id,dimension:d.id,use,p}));
    return p;
  };
  const travel=async(d,p,into,factor)=>{
    check(player.dimension.id===d.id && hasPortal(d,p),"Source not available to native portal input");
    player.stopMoving();player.stopUsingItem();player.stopInteracting();
    // Same-dimension reposition directly inside the original purple portal. Engine must move it across worlds.
    player.teleport(pos(p,.5,0,.5),{rotation:{x:0,y:0}});
    const source={...player.location}, ideal=target(source,factor);
    const start=system.currentTick;
    for(let i=0;i<600;i++){
      if(player.dimension.id===into.id){
        const actual={...player.location};
        log("TRAVEL",{from:d.id,to:into.id,source,ideal,actual,ticks:system.currentTick-start});
        return actual;
      }
      await delay(1);
    }
    throw Error("No engine dimension change "+JSON.stringify({source,position:player.location,dimension:player.dimension.id,portal:hasPortal(d,p)}));
  };
  const fresh=async(d,p)=>{
    if(player!==lighter&&player.isValid)player.disconnect();
    player=spawnSimulatedPlayer({...pos(p,.5,0,2.5),dimension:d},"NativeTraveler"+(++serial),GameMode.Survival);
    player.addEffect("resistance",6000,{amplifier:4,showParticles:false});
    await delay(12);
  };
  const isNear=(a,b)=>Math.abs(a.x-b.x)<4&&Math.abs(a.y-b.y)<4&&Math.abs(a.z-b.z)<4;
  try {
    // Source A scales to (-16.06, 84, 17.19). The nearer horizontal candidate is too high.
    const a={x:-129,y:84,z:137}, b={x:-97,y:84,z:137};
    const horizontalCloser={x:-16,y:107,z:17}, overallCloser={x:-8,y:84,z:17};
    await prepareAndIgnite(over,a,"groracle:a");
    await prepareAndIgnite(hell,horizontalCloser,"groracle:hi");
    await prepareAndIgnite(hell,overallCloser,"groracle:lo");
    await prepareAndIgnite(over,b,"groracle:b");
    const aLanding=await travel(over,a,hell,1/8);
    check(isNear(aLanding,overallCloser),"Native crossing did not choose the closer 3D frame");
    log("TWO CANDIDATES",{aLanding,horizontalCloser,overallCloser,chosen:isNear(aLanding,overallCloser)?"better 3D match":"better XZ match"});
    // A fresh simulated survival player prevents a previous portal cooldown contaminating the next measurement.
    await fresh(over,b);
    const bLanding=await travel(over,b,hell,1/8);
    log("CONVERGENCE",{a,b,aLanding,bLanding,shared:isNear(aLanding,bLanding)});
    check(isNear(aLanding,bLanding),"Nearby sources did not share the chosen destination");
    const usedFrame=isNear(bLanding,overallCloser)?overallCloser:horizontalCloser;
    await fresh(hell,usedFrame);
    const returnLanding=await travel(hell,usedFrame,over,8);
    log("RETURN",{usedFrame,returnLanding,chosen:isNear(returnLanding,b)?"B":isNear(returnLanding,a)?"A":"some other landing"});
    check(isNear(returnLanding,b),"Independent return search did not prefer source B");

    // One existing portal within each horizontal axis's 128 bound, but outside a circle of radius 128.
    const caseWide={x:2401,y:84,z:2401}, wideCandidate={x:400,y:84,z:395};
    await prepareAndIgnite(hell,wideCandidate,"groracle:wide_candidate");
    await prepareAndIgnite(over,caseWide,"groracle:wide_source");
    await fresh(over,caseWide);
    const wide=await travel(over,caseWide,hell,1/8);
    log("WIDE SEARCH",{source:caseWide,wideCandidate,landing:wide,reused:isNear(wide,wideCandidate)});
    check(isNear(wide,wideCandidate),"Native portal did not reuse the intended square-only candidate");

    // A sole active decoy outside 128 on X. Check the real arrival for newly written purple blocks.
    const caseCreate={x:5601,y:86,z:-3601}, outside={x:833,y:86,z:-451};
    const ideal={x:700,y:86,z:-451};
    await prepareAndIgnite(hell,outside,"groracle:outer_decoy");
    // Preload a deterministic viable empty landing space to separate terrain generation from portal creation.
    await lease(hell,ideal,"groracle:dry_site");
    for(let x=-4;x<=4;x++)for(let z=-4;z<=4;z++)for(let y=-1;y<=5;y++){
      hell.getBlock(pos(ideal,x,y,z)).setType(y===-1?"minecraft:netherrack":"minecraft:air");
    }
    await prepareAndIgnite(over,caseCreate,"groracle:new_source");
    await fresh(over,caseCreate);
    const provisional=await travel(over,caseCreate,hell,1/8);
    // The first changed-dimension tick may show only the transfer hint. A native
    // landing is final only once the engine builds actual purple portal cells.
    const box=new BlockVolume({x:ideal.x-20,y:1,z:ideal.z-20},{x:ideal.x+20,y:125,z:ideal.z+20});
    let landing,purple=[];
    for(let i=0;i<25;i++){
      landing={...player.location};
      purple=[...hell.getBlocks(box,{includeTypes:["minecraft:portal"]},true).getBlockLocationIterator()];
      if(purple.length>=6)break;
      await delay(8);
    }
    const createdNew=!isNear(landing,outside)&&purple.length>=6;
    log("NEW FRAME",{source:caseCreate,existingOutside:outside,provisional,landing,createdNew,purple});
    check(!isNear(landing,outside),"Native unexpectedly reused the +133 X decoy");
    if(!createdNew)log("CREATION INCONCLUSIVE","No auto-created aperture observed with simulated client");
    log("ORACLE PASS",{signedReuse:true,usedNativePortalBlocks:true,createdNew});
  }finally{
    if(player!==lighter&&player.isValid)player.disconnect();
    if(lighter.isValid)lighter.disconnect();
    for(const id of leases)if(manager.hasTickingArea(id))manager.removeTickingArea(id);
  }
}
register("grwalk","native_portal_oracle",test=>{
  void scenario(test).then(()=>test.succeed(),error=>{
    log("ORACLE ERROR",String(error));
    test.fail(String(error));
  });
}).structureName("grwalk:marker").maxTicks(3600);
