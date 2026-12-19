import { Direction, GameMode, ItemStack, system, world } from "@minecraft/server";
import { register } from "@minecraft/server-gametest";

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
  const player=test.spawnSimulatedPlayer({x:0,y:1,z:0},"NativePortalOracle",GameMode.Survival);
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
    player.teleport(pos(p,0.5,0,2.5),{dimension:d,rotation:{x:30,y:180}});
    player.stopInteracting();player.stopUsingItem();
    await delay(25);
    player.selectedSlotIndex=0;
    player.getComponent("minecraft:inventory").container.setItem(0,new ItemStack("minecraft:flint_and_steel"));
    const use=player.useItemInSlotOnBlock(0,test.relativeBlockLocation(pos(p,0,-1)),Direction.Up,{x:.5,y:1,z:.5});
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
    check(isNear(aLanding,overallCloser)||isNear(aLanding,horizontalCloser),"Native crossing did not reuse an existing frame");
    log("TWO CANDIDATES",{aLanding,horizontalCloser,overallCloser,chosen:isNear(aLanding,overallCloser)?"better 3D match":"better XZ match"});
    // Separate fake player setup (one source at a time is re-used, not a direct crossing).
    // Clearing contact for at least 15 seconds prevents a previous portal cooldown contaminating the next measurement.
    player.teleport(pos(b,.5,0,2.5),{dimension:over});
    await delay(320);
    const bLanding=await travel(over,b,hell,1/8);
    log("CONVERGENCE",{a,b,aLanding,bLanding,shared:isNear(aLanding,bLanding)});
    log("ORACLE PASS",{signedReuse:true,usedNativePortalBlocks:true});
  }finally{
    for(const id of leases)if(manager.hasTickingArea(id))manager.removeTickingArea(id);
  }
}
register("grwalk","native_portal_oracle",test=>{
  void scenario(test).then(()=>test.succeed(),error=>{
    log("ORACLE ERROR",String(error));
    test.fail(String(error));
  });
}).structureName("grwalk:marker").maxTicks(2200);
