// Test-only survival water and bed behavior, appended after portal probe helpers.
const mechWaterTarget={x:0,y:81,z:0};
const mechNetherBeds=[{x:14,y:81,z:0},{x:30,y:81,z:0}];
const mechIsBed=b=>b?.typeId==='minecraft:bed'||b?.typeId.endsWith('_bed');
const mechIsWater=b=>b?.typeId==='minecraft:water'||b?.typeId==='minecraft:flowing_water';
const mechSlot=p=>p.getComponent('minecraft:inventory').container;
const mechSpawn=p=>{
  const s=p.getSpawnPoint();
  return s?{x:s.x,y:s.y,z:s.z,dimension:s.dimension.id}:null;
};
let mech;
world.afterEvents.explosion.subscribe(e=>{
  const m=mech;
  if(m)m.explosions.push({dimension:e.dimension.id,impacted:e.getImpactedBlocks().length});
});
world.beforeEvents.playerInteractWithBlock.subscribe(e=>{
  const m=mech;
  if(!m||e.player.id!==m.player.id)return;
  const d=e.player.dimension,p=e.block.location;
  const info={dimension:d.id,block:e.block.typeId,position:p,item:e.itemStack?.typeId,cancelled:false};
  m.events.push(info);
  if(d.id!==probeNether)return;
  if(e.itemStack?.typeId==='minecraft:water_bucket'&&e.blockFace===Direction.Up){
    const target=probePos(p,0,1);
    if(!probeEqual(target,mechWaterTarget)||!d.getBlock(target)?.isAir)return;
    e.cancel=true;
    info.cancelled=true;
    info.mechanic='water';
    const slot=e.player.selectedSlotIndex;
    system.run(()=>{
      if(!m.player.isValid||m.player.dimension.id!==probeNether||!d.getBlock(target)?.isAir)return;
      const inventory=mechSlot(m.player),held=inventory.getItem(slot);
      if(held?.typeId!=='minecraft:water_bucket'||held.amount!==1)return;
      inventory.setItem(slot,new ItemStack('minecraft:bucket'));
      m.waterChanges++;
      const effect=probePos(target,.5,.4,.5);
      try{d.playSound('random.fizz',effect);m.fizzCall=true;}catch(error){m.fizzError=String(error);}
      try{d.spawnParticle('minecraft:basic_smoke_particle',effect);m.steamCall=true;}
      catch(error){m.steamError=String(error);}
    });
  }else if(mechIsBed(e.block)&&m.activeBed?.some(b=>probeEqual(b,p))){
    e.cancel=true;
    info.cancelled=true;
    info.mechanic='bed';
    info.half=e.block.permutation.getState('head_piece_bit')?'head':'foot';
    if(m.bedPending)return;
    m.bedPending=true;
    const pair=m.activeBed.slice();
    system.run(()=>{
      try{
        if(!m.player.isValid||m.player.dimension.id!==probeNether||!pair.every(at=>mechIsBed(d.getBlock(at))))return;
        for(const at of pair)probeSet(d,at,'minecraft:air');
        const center={x:pair.reduce((a,b)=>a+b.x,0)/2+.5,y:p.y+.5,z:pair.reduce((a,b)=>a+b.z,0)/2+.5};
        const ok=d.createExplosion(center,5,{breaksBlocks:true,causesFire:true});
        m.bedChanges.push({half:info.half,ok,center});
      }finally{m.bedPending=false;}
    });
  }
});
function mechBedPair(d,origin){
  const pair=[];
  for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){
    const at=probePos(origin,x,0,z);
    if(mechIsBed(d.getBlock(at)))pair.push(at);
  }
  return pair;
}
function mechPlatform(d,origin){
  for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++)
    probeSet(d,probePos(origin,x,-1,z),'minecraft:stone');
}
async function mechMain(test){
  world.setDynamicProperty(START_MODE,'manual');
  const over=world.getDimension('overworld'),nether=world.getDimension(probeNether);
  const p=test.spawnSimulatedPlayer({x:0,y:1,z:0},'GoldenrockNetherMechanics',GameMode.Survival);
  const m={player:p,waterChanges:0,bedChanges:[],events:[],explosions:[],fizzCall:false,steamCall:false};
  mech=m;
  const manager=world.tickingAreaManager,ids=[];
  const reserve=async(d,origin,end,id)=>{
    await manager.createTickingArea(id,{dimension:d,from:probePos(origin,-4,-2,-4),to:probePos(end,4,4,4)});
    ids.push(id);
  };
  const waitFor=async(predicate,ticks=20)=>{
    for(let i=0;i<ticks;i++){if(predicate())return true;await wait();}
    return predicate();
  };
  const place=async(d,origin,type)=>{
    p.teleport(probeStand(origin),{dimension:d,rotation:{x:30,y:180}});
    // A previous simulated use can retain the normal item-use cooldown.
    p.stopUsingItem();
    p.stopInteracting();
    await probeDelay(24);
    p.selectedSlotIndex=0;
    mechSlot(p).setItem(0,new ItemStack(type,1));
    const floor=probePos(origin,0,-1),relative=test.relativeBlockLocation(floor);
    const used=p.useItemInSlotOnBlock(0,relative,Direction.Up,{x:.5,y:1,z:.5});
    log('NETHER MECHANICS ITEM INPUT '+JSON.stringify({dimension:p.dimension.id,item:type,used,
      floor,relative,block:d.getBlock(floor)?.typeId,position:p.location}));
    return used;
  };
  const useBed=async(d,at)=>{
    // Aim at the top surface while standing directly over the requested half.
    p.teleport(probePos(at,.5,1,.5),{dimension:d,rotation:{x:89,y:0}});
    p.stopUsingItem();
    p.stopInteracting();
    await probeDelay(24);
    p.selectedSlotIndex=0;
    const inv=mechSlot(p),start=m.events.length,coord=test.relativeBlockLocation(at);
    const seen=()=>m.events.slice(start).some(e=>e.dimension===d.id&&probeEqual(e.position,at));
    inv.setItem(0,undefined);
    const ray=p.interact();
    if(await waitFor(seen,4))return {mode:'empty-hand ray',ray};
    p.stopInteracting();
    const direct=p.interactWithBlock(coord,Direction.Up);
    if(await waitFor(seen,4))return {mode:'empty-hand relative',ray,direct};
    p.stopInteracting();
    await probeDelay(20);
    // Inert held item still uses the bed normally, but exercises the input
    // path that reliably dispatches a before-event for simulated clients.
    inv.setItem(0,new ItemStack('minecraft:stick'));
    const item=p.useItemInSlotOnBlock(0,coord,Direction.Up,{x:.5,y:.5,z:.5});
    return {mode:await waitFor(seen,4)?'inert-held-item relative':'no observed interaction',ray,direct,item};
  };
  const check=(condition,message)=>{if(!condition)throw Error(message+' '+JSON.stringify({
    events:m.events,explosions:m.explosions,bedChanges:m.bedChanges,waterChanges:m.waterChanges,
    slot:mechSlot(p).getItem(0)?.typeId}));};

  const nativeWater={x:17,y:145,z:18},nativeBed={x:30,y:145,z:18};
  const spawnPosition={x:37,y:145,z:18,dimension:over};
  try{
    await reserve(over,nativeWater,spawnPosition,'grprobe:mechanics_over');
    await reserve(nether,mechWaterTarget,mechNetherBeds[1],'grprobe:mechanics_nether');
    mechPlatform(over,nativeWater);
    mechPlatform(over,nativeBed);
    mechPlatform(over,spawnPosition);
    [mechWaterTarget,...mechNetherBeds].forEach(o=>mechPlatform(nether,o));
    world.setTimeOfDay(6000);
    p.addEffect('resistance',1200,{amplifier:4,showParticles:false});

    check(await place(over,nativeWater,'minecraft:water_bucket'),'Native water item use failed');
    check(await waitFor(()=>mechIsWater(over.getBlock(nativeWater))),'Native placement did not create water');
    check(mechSlot(p).getItem(0)?.typeId==='minecraft:bucket','Native water bucket did not become empty');
    check(m.waterChanges===0,'Native water was intercepted');
    log('NETHER MECHANICS NATIVE WATER PASS');

    const customUse=await place(nether,mechWaterTarget,'minecraft:water_bucket');
    check(await waitFor(()=>m.waterChanges===1),'No scoped, once-only evaporation; use result '+customUse);
    await probeDelay(18);
    const bucket=mechSlot(p).getItem(0);
    check(bucket?.typeId==='minecraft:bucket'&&bucket.amount===1,'Expected one ordinary empty bucket');
    check(nether.getBlock(mechWaterTarget)?.isAir,'Water remained at the evaporated target');
    check(m.events.filter(row=>row.mechanic==='water'&&row.cancelled).length===1,'Water was not canceled exactly once');
    check(m.fizzCall&&m.steamCall,'Failed to request one fizz and smoke effect');
    log('NETHER MECHANICS EVAPORATION PASS '+JSON.stringify({customUse,waterChanges:m.waterChanges,
      inventory:bucket.typeId,source:false,fizzCall:m.fizzCall,steamCall:m.steamCall}));

    const placedNativeBed=await place(over,nativeBed,'minecraft:bed');
    check(await waitFor(()=>mechBedPair(over,nativeBed).length===2),'Native bed placement failed '+placedNativeBed);
    const nativePair=mechBedPair(over,nativeBed),beforeExpl=m.explosions.length;
    const usedNative=await useBed(over,nativePair[0]);
    await probeDelay(10);
    check(usedNative.mode!=='no observed interaction'&&nativePair.every(at=>mechIsBed(over.getBlock(at)))&&m.explosions.length===beforeExpl,
      'Native bed did not remain after interaction');
    check(m.events.some(row=>row.dimension===over.id&&(row.block==='minecraft:bed'||row.block.endsWith('_bed'))&&!row.cancelled),
      'Native bed interaction event was not observed');
    log('NETHER MECHANICS NATIVE BED PASS '+JSON.stringify(usedNative));

    p.setSpawnPoint(spawnPosition);
    const oldSpawn=mechSpawn(p);
    check(oldSpawn&&oldSpawn.dimension===over.id,'Cannot force the independent respawn control');
    for(const [i,half] of ['foot','head'].entries()){
      const origin=mechNetherBeds[i];
      const placed=await place(nether,origin,'minecraft:bed');
      check(await waitFor(()=>mechBedPair(nether,origin).length===2),'Nether bed placement failed '+placed);
      const pair=mechBedPair(nether,origin);
      const at=pair.find(b=>Boolean(nether.getBlock(b).permutation.getState('head_piece_bit'))===(half==='head'));
      check(at,'Did not find '+half+' half from vanilla block state');
      m.activeBed=pair;
      const previous=m.bedChanges.length,priorExplosions=m.explosions.length;
      const used=await useBed(nether,at);
      check(await waitFor(()=>m.bedChanges.length===previous+1),'No scoped '+half+' explosion; use result '+JSON.stringify(used));
      await probeDelay(8);
      check(m.bedChanges.length===previous+1&&m.bedChanges[previous].half===half&&m.bedChanges[previous].ok,
        'Wrong or duplicate explosion for '+half);
      check(m.explosions.length===priorExplosions+1&&m.explosions.at(-1).dimension===probeNether&&m.explosions.at(-1).impacted>0,
        'Real damaging explosion event was not observed in the stub Nether');
      check(pair.every(b=>!mechIsBed(nether.getBlock(b))),'A bed half survived');
      check(JSON.stringify(mechSpawn(p))===JSON.stringify(oldSpawn),'The original respawn changed');
      m.activeBed=undefined;
      log('NETHER MECHANICS '+half.toUpperCase()+' BED INPUT '+JSON.stringify(used));
    }
    check(nativePair.every(at=>mechIsBed(over.getBlock(at)))&&mechIsWater(over.getBlock(nativeWater)),
      'Overworld control was modified by a Nether action');
    log('NETHER MECHANICS PROOF PASS '+JSON.stringify({
      waterChanges:m.waterChanges,bedChanges:m.bedChanges,explosions:m.explosions,
      initialRespawn:oldSpawn,finalRespawn:mechSpawn(p),overworldControlsUntouched:true
    }));
  }finally{
    mech=undefined;
    if(p.isValid)p.teleport(probeStand(spawnPosition),{dimension:over});
    for(const id of ids)if(manager.hasTickingArea(id))manager.removeTickingArea(id);
  }
}
register('grwalk','nether_mechanics',test=>{
  void mechMain(test).then(()=>test.succeed(),e=>{
    log('ERROR NETHER MECHANICS PROOF '+e);
    test.fail(String(e));
  });
}).structureName('grwalk:marker').maxTicks(1000);
