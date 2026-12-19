// Disposable natural spawning test. Appended to the atmosphere GameTest copy.
const naturalAllowed=new Set(['minecraft:ghast','minecraft:zombie_pigman']);
const naturalTarget={x:-17,y:40,z:17};
let naturalProbe;
world.afterEvents.entitySpawn.subscribe(event=>{
  const probe=naturalProbe,entity=event.entity;
  if(!probe||!entity.isValid||entity.dimension.id!==probe.dimension.id||entity.typeId==='minecraft:player')return;
  if(!naturalAllowed.has(entity.typeId)&&!entity.getComponent('minecraft:health'))return;
  const type=entity.typeId,cause=String(event.cause),location={...entity.location};
  const row={type,cause,location,tick:system.currentTick};
  probe.events.push(row);
  if(probe.events.length<=32||!naturalAllowed.has(type))log('NETHER ECOLOGY EVENT '+JSON.stringify(row));
});
function countsNaturally(events) {
  const counts={};
  for(const event of events)if(event.cause==='Spawned')counts[event.type]=(counts[event.type]??0)+1;
  return counts;
}
function scopeFloor(id) { return [7,13,87,88].includes(id); }
async function candidateSpace(area,spot) {
  const dryColumns={twoHigh:0,fiveWide:0};
  const read=area.readExpected;
  // An observational geometry proxy, not the engine's species predicate.
  for(let dx=-44;dx<=44;dx+=2){
    for(let dz=-44;dz<=44;dz+=2){
      const distance=Math.hypot(dx,dz);
      if(distance<24||distance>44)continue;
      const x=spot.x+dx,z=spot.z+dz;
      let possible=false,large=false;
      for(let y=Math.max(2,spot.y-20);y<=Math.min(HEIGHT_FOR_SPAWN-6,spot.y+20);y++){
        if(Math.hypot(dx,dz,y-spot.y)>44||!scopeFloor(read(x,y-1,z))||read(x,y,z)!==0||read(x,y+1,z)!==0)continue;
        possible=true;
        if(large)continue;
        let fits=true;
        clearance:for(let ix=-2;ix<=2;ix++)for(let iz=-2;iz<=2;iz++)for(let iy=0;iy<5;iy++)
          if(read(x+ix,y+iy,z+iz)!==0){fits=false;break clearance;}
        if(fits)large=true;
      }
      if(possible)dryColumns.twoHigh++;
      if(large)dryColumns.fiveWide++;
    }
    if(dx%8===0)await wait();
  }
  return dryColumns;
}
const HEIGHT_FOR_SPAWN=128;
function livingPresent(dimension) {
  return dimension.getEntities().filter(e=>e.isValid&&e.typeId!=='minecraft:player'&&e.getComponent('minecraft:health'))
    .map(e=>e.typeId).sort();
}
async function watchNatural(testLabel,probe,ticks,stopIfBoth=false) {
  const start=system.currentTick;
  for(let i=0;i<ticks;i++){
    if(i%100===0)log('NETHER ECOLOGY WATCH '+JSON.stringify({testLabel,ticks:i,
      enabled:world.gameRules.doMobSpawning,counts:countsNaturally(probe.events)}));
    const seen=countsNaturally(probe.events);
    if(stopIfBoth&&i>=300&&[...naturalAllowed].every(type=>seen[type]))break;
    await wait();
  }
  return {ticks:system.currentTick-start,counts:countsNaturally(probe.events),
    allEvents:probe.events.length,present:livingPresent(probe.dimension)};
}
function nativeDryLanding(d) {
  for(let r=0;r<=22;r++)for(let z=-r;z<=r;z++)for(let x=-r;x<=r;x++){
    if(Math.max(Math.abs(x),Math.abs(z))!==r)continue;
    for(let y=31;y<=116;y++){
      try{
        const below=d.getBlock({x,y:y-1,z})?.typeId;
        if(!['minecraft:netherrack','minecraft:soul_sand','minecraft:gravel','minecraft:basalt',
          'minecraft:blackstone','minecraft:soul_soil','minecraft:crimson_nylium','minecraft:warped_nylium'].includes(below))continue;
        if(d.getBlock({x,y,z})?.isAir&&d.getBlock({x,y:y+1,z})?.isAir)return {x:x+.5,y,z:z+.5};
      }catch{}
    }
  }
  throw Error('Native spawn diagnostic could not find a safe dry floor');
}
async function naturalMain(test) {
  world.setDynamicProperty(START_MODE,'manual');
  const custom=world.getDimension(TEST_NETHER),manager=world.tickingAreaManager;
  const selected=selectSeed(worldSeed());
  if(selected!=='1024')throw Error('Ecology proof used an unexpected save seed: '+selected);
  const p=test.spawnSimulatedPlayer({x:0,y:1,z:0},'NaturalNetherTester',GameMode.Survival);
  const old=world.gameRules.doMobSpawning;
  const releases=[];
  bootstrap=true;
  try{
    world.gameRules.doMobSpawning=false;
    const radius=3;
    releases.push(await reserve(manager,custom,netherChunkArea(naturalTarget,radius),'grprobe:natural_area'));
    const area=await prepareNetherArea(custom,BigInt(selected),naturalTarget,radius);
    const frame=findDryFrame(custom,area,naturalTarget),entry=stand(frame);
    const geometry=await candidateSpace(area,relative(frame,0,0,1));
    const at={x:Math.floor(entry.x),y:Math.floor(entry.y),z:Math.floor(entry.z)};
    assertAtmosphere(custom,at,true);
    if(!p.tryTeleport(entry,{dimension:custom,checkForBlocks:true})||p.dimension.id!==custom.id)
      throw Error('Could not safely enter the natural spawn test');
    p.addEffect('resistance',1800,{amplifier:4,showParticles:false});
    log('NETHER ECOLOGY TARGET '+JSON.stringify({seed:selected,entry,chunks:area.chunks,
      writeTicks:area.elapsed,geometry,difficulty:typeof world.getDifficulty==='function'?world.getDifficulty():null}));
    naturalProbe={dimension:custom,events:[]};
    const off=await watchNatural('custom disabled',naturalProbe,160);
    if(off.allEvents!==0||off.present.length!==0)throw Error('Mob-spawning-off control saw living mobs: '+JSON.stringify(off));

    naturalProbe={dimension:custom,events:[]};
    world.gameRules.doMobSpawning=true;
    const on=await watchNatural('custom enabled',naturalProbe,1100,true);
    const unexpected=[...Object.keys(on.counts),...on.present].filter(type=>!naturalAllowed.has(type));
    if(unexpected.length||![...naturalAllowed].every(type=>on.counts[type])){
      log('NETHER ECOLOGY CUSTOM INCONCLUSIVE '+JSON.stringify({on,geometry,unexpected}));
      // If a simulated player cannot trigger the normal native Nether either,
      // the bounded custom zero-result is not evidence that the rules don't work.
      const native=world.getDimension('nether');
      releases.push(await reserve(manager,native,netherChunkArea({x:0,y:64,z:0},radius),'grprobe:native_natural'));
      const nativeSpot=nativeDryLanding(native);
      if(!p.tryTeleport(nativeSpot,{dimension:native,checkForBlocks:true}))throw Error('Native diagnostic landing rejected');
      naturalProbe={dimension:native,events:[]};
      const nativeResult=await watchNatural('native diagnostic',naturalProbe,500);
      log('NETHER ECOLOGY NATIVE DIAGNOSTIC '+JSON.stringify(nativeResult));
      throw Error('Natural custom roster evidence incomplete: '+JSON.stringify({on,nativeResult,geometry,unexpected}));
    }
    log('NETHER NATURAL ECOLOGY PASS '+JSON.stringify({off,on,entry,geometry,chunks:area.chunks,nativeRulesPreserved:true}));
  }finally{
    naturalProbe=undefined;
    world.gameRules.doMobSpawning=old;
    if(p.isValid)p.teleport({x:0,y:151,z:0},{dimension:world.getDimension('overworld')});
    for(const release of releases.reverse())release();
    bootstrap=false;
  }
}
register('grwalk','nether_natural',test=>{
  void naturalMain(test).then(()=>test.succeed(),e=>{
    log('ERROR NETHER NATURAL ECOLOGY '+e+' '+e.stack);
    test.fail(String(e));
  });
}).structureName('grwalk:marker').maxTicks(6000);
