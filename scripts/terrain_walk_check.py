"""Run a player-paced terrain walk on Bedrock Dedicated Server (disposable world only)."""
import json
import struct


def walk_probe_assets(bp,mode,long_run=False,ahead=False,camera=False,horizon=None,stream_windows=True,horizon_pin=False,expect_skyline=False,camera_strip=False,profile_stages=False, split_population=False):
    manifest=bp/"manifest.json"
    pack=json.loads(manifest.read_text())
    pack["dependencies"].append({"module_name":"@minecraft/server-gametest","version":"1.0.0-beta"})
    manifest.write_text(json.dumps(pack))
    tile=bp/"structures"/"grwalk"/"marker.mcstructure"
    tile.parent.mkdir(parents=True)
    int32=lambda value:struct.pack("<i",value)
    def tag(typ, key, data):
        key=key.encode()
        return bytes([typ])+struct.pack("<H",len(key))+key+data
    def tags(typ,data):
        return bytes([typ])+int32(len(data))+b"".join(data)
    def group(*data):
        return b"".join(data)+b"\0"
    material=group(tag(8,"name",b"\x0f\x00minecraft:stone"),tag(10,"states",group()),tag(3,"version",int32(18168865)))
    palette=group(tag(10,"default",group(tag(9,"block_palette",tags(10,[material])),tag(10,"block_position_data",group()))))
    layer=[int32(0)]+[int32(-1)]*26
    block_indices=tags(9,[tags(3,layer),tags(3,[int32(-1)]*27)])
    structure=group(tag(9,"block_indices",block_indices),tag(9,"entities",tags(10,[])),tag(10,"palette",palette))
    tile.write_bytes(tag(10,"",group(tag(3,"format_version",int32(1)),tag(9,"size",tags(3,[int32(3)]*3)),
                                   tag(10,"structure",structure),tag(9,"structure_world_origin",tags(3,[int32(0)]*3)))))
    runtime=bp/"scripts"/"world"/"terrain"/"runtime.js"
    with runtime.open("a") as script:
        script.write("\nconst HORIZON_PROBE="+json.dumps(horizon)+";\nconst HORIZON_PIN="+json.dumps(horizon_pin)+";\nconst EXPECT_SKYLINE="+json.dumps(expect_skyline)+";\nprofileTerrainStages="+json.dumps(profile_stages)+";\nsplitPopulation="+json.dumps(split_population)+";\ncameraStripEnabled="+json.dumps(camera_strip)+";\nstartupSkylineEnabled=(HORIZON_PROBE===null);\nstreamWindowsEnabled="+json.dumps(stream_windows)+";\nif(HORIZON_PROBE===8)testHorizonRadius=8;\nwriterMode="+json.dumps(mode)+"; allowFuture="+json.dumps(ahead)+"; useCameraCone="+json.dumps(camera)+";\n")
        script.write("""
import { register } from '@minecraft/server-gametest';
let replayControl=false;
system.afterEvents.scriptEventReceive.subscribe(e=>{
  if(e.id==='grlive:replaycontrol'){replayControl=true;log('REPLAY CONTROL ENABLED');}
});
register('grwalk','stream',test=>{
  const player=test.spawnSimulatedPlayer({x:0,y:1,z:0},'GoldenrockWalker');
  if(replayControl)system.run(()=>{
    if(player.dimension.id===ID)
      player.teleport(world.getDefaultSpawnLocation(),{dimension:world.getDimension('overworld')});
    void enter(player,savedSeed(),true);
  });
  const phases={writableReady:0,storedUnloaded:0,writableMissing:0,unloadedMissing:0};
  const warmAt={}, byRing={}, turns={};
  let travelYaw=-55;
  const travelTurn=(elapsed)=>elapsed>=1200&&elapsed<=1260?{label:'90deg',since:elapsed-1200,yaw:35}:
    elapsed>=1760&&elapsed<=1820?{label:'180deg',since:elapsed-1760,yaw:125}:null;
  const sampleCone=(cx,cz,phase)=>{
    const d=player.dimension, sample={writableReady:0,storedUnloaded:0,writableMissing:0,unloadedMissing:0};
    const dir=player.getViewDirection(), breakdown={};
    const detailed=profileTerrainStages&&(phase==='travel'||phase.startsWith('turn'));
    const reach=detailed?8:6;
    for(let dx=-reach;dx<=reach;dx++)for(let dz=-reach;dz<=reach;dz++){
      const ring=Math.max(Math.abs(dx),Math.abs(dz));
      const f=dx*dir.x+dz*dir.z, side=Math.abs(dx*dir.z-dz*dir.x);
      if(ring<(detailed?1:4)||f<=0||side>f)continue;
      const x=cx+dx,z=cz+dz, stored=isVisible(x,z), writable=loaded(d,x,z);
      const state=stored?(writable?'writableReady':'storedUnloaded'):(writable?'writableMissing':'unloadedMissing');
      if(ring>=4&&ring<=6)sample[state]++;
      if(detailed){
        const band=ring<=3?'1-3':ring<=6?'4-6':'7-8';
        const counts=breakdown[band]??=(Object.fromEntries(Object.keys(sample).map(k=>[k,0])));
        counts[state]++;
      }
    }
    if(phase==='travel'){
      for(const k of Object.keys(sample))phases[k]+=sample[k];
      for(const [band,counts] of Object.entries(breakdown)){
        const totals=byRing[band]??=(Object.fromEntries(Object.keys(sample).map(k=>[k,0])));
        for(const [state,count] of Object.entries(counts))totals[state]+=count;
      }
    }else if(phase.startsWith('turn'))turns[phase]=breakdown;
    else warmAt[phase]=sample;
  };
  let pin,origin,seen=0,visible=0,wanted=0,blocked=0,commands=0,late=0,elapsed=0,leftStarter=false,tailSeen=0,tailWanted=0,lookReady=0,lookWanted=0,blockedRun=0,firstStall;
  const steps=system.runInterval(()=>{
    if(!player.isValid){system.clearRun(steps);return;}
    if(player.dimension.id!==ID)return;
    if(!origin){
      origin={...player.location};
      if(HORIZON_PROBE===null&&streamWindowsEnabled&&WALK_TICKS>=2400){
        const key='grprobe:walk-origin';
        if(replayControl){
          if(JSON.stringify(origin)!==world.getDynamicProperty(key)){
            test.fail('Saved control did not land at the original coordinates');
            system.clearRun(steps);return;
          }
        }else world.setDynamicProperty(key,JSON.stringify(origin));
        sampleCone(coord(origin.x),coord(origin.z),'arrival');
      }
      if(EXPECT_SKYLINE){
        const cx=coord(origin.x),cz=coord(origin.z), source=JSON.parse(world.getDynamicProperty(START_CHUNK));
        const sample=startupSample(startupFootprint(source.x,source.z),0);
        const front=sample.forward.filter(b=>b.r>=4).reduce((n,b)=>n+b.placed,0);
        const footprint=near(cx,cz,0,0,arrivalRadius);
        const visible=footprint.filter(q=>isVisible(q.x,q.z)).length;
        const full=near(cx,cz,0,0,2).filter(q=>done(q.x,q.z)).length;
        if((guardedReveal?visible!==footprint.length||full!==25:front<13||sample.full<25)||!near(cx,cz,0,0,1).every(q=>done(q.x,q.z))){
          test.fail('Fresh world arrived before the complete terrain footprint was ready');
          system.clearRun(steps);return;
        }
        const fromPlayer=near(cx,cz,0,0,11),d=player.dimension;
        const skyline=[];
        for(let radius=4;radius<=11;radius++){
          const ring=fromPlayer.filter(q=>Math.max(Math.abs(q.x-cx),Math.abs(q.z-cz))===radius);
          let ready=0,writable=0;
          for(const q of ring)if(isVisible(q.x,q.z)){
            ready++;
            if(loaded(d,q.x,q.z))writable++;
          }
          skyline.push({radius,total:ring.length,ready,writable});
        }
        if(guardedReveal&&completeOuterRing&&world.tickingAreaManager?.maxChunkCount>=289&&skyline.find(r=>r.radius===8)?.writable!==64){
          test.fail('The complete eighth arrival ring is missing despite sufficient native capacity');
          system.clearRun(steps);return;
        }
        const outer=fromPlayer.filter(q=>{
          const dx=q.x-cx,dz=q.z-cz,r=Math.max(Math.abs(dx),Math.abs(dz));
          const forward=-.5*dx+.8660254037844386*dz,side=Math.abs(.8660254037844386*dx+.5*dz);
          return r>=8&&forward>0&&side<=forward;
        });
        const forwardOuter={total:outer.length,ready:outer.filter(q=>isVisible(q.x,q.z)&&loaded(d,q.x,q.z)).length};
        log('SKYLINE AUTO PASS '+JSON.stringify({seed:savedSeed(),front,full,visible,guardedReveal,skyline,forwardOuter}));
      }
    }
    elapsed++;
    if(HORIZON_PROBE!==null){
      const d=player.dimension, cx=coord(origin.x),cz=coord(origin.z);
      if(HORIZON_PIN&&elapsed===21){
        const mgr=world.tickingAreaManager, id='grprobe:distant_strip';
        const tiles=[];
        // A 15-chunk slice of the outer ring; independent of simulated-player facing.
        for(let dx=-2;dx<=2;dx++)for(let dz=6;dz<=8;dz++)tiles.push({x:cx+dx,z:cz+dz});
        const opts={dimension:d,from:point(cx,cz,-32,64,96),to:point(cx,cz,47,64,143)};
        pin={id,tiles,started:system.currentTick,initial:tiles.filter(t=>loaded(d,t.x,t.z)).length,settled:false};
        try{
          if(!mgr?.hasCapacity(opts))pin.error='no capacity';
          else {
            pin.timeout=system.runTimeout(()=>{
              if(!pin.settled){pin.error='area load timeout';if(mgr.hasTickingArea(id))mgr.removeTickingArea(id);}
            },100);
            mgr.createTickingArea(id,opts).then(()=>{
              pin.settled=true;
              pin.loadTicks=system.currentTick-pin.started;
              system.clearRun(pin.timeout);
            },e=>{pin.error=String(e);system.clearRun(pin.timeout);});
          }
        }catch(e){pin.error=String(e);system.clearRun(pin.timeout);}
      }
      if(![20,200,400,600].includes(elapsed))return;
      const rims=[];
      for(let r=4;r<=8;r++){
        let readable=0,visible=0,full=0,tally=0;
        for(let dx=-r;dx<=r;dx++)for(let dz=-r;dz<=r;dz++){
          if(Math.max(Math.abs(dx),Math.abs(dz))!==r)continue;
          const x=cx+dx,z=cz+dz;
          tally++;
          if(loaded(d,x,z))readable++;
          if(isVisible(x,z))visible++;
          if(done(x,z))full++;
        }
        rims.push({r,readable,visible,full,tally});
      }
      const strip=pin&&{requested:pin.tiles.length,initial:pin.initial,settled:pin.settled,
        loadTicks:pin.loadTicks,error:pin.error,
        writable:pin.tiles.filter(t=>loaded(d,t.x,t.z)).length,placed:pin.tiles.filter(t=>isVisible(t.x,t.z)).length};
      const result=JSON.stringify({radius:HORIZON_PROBE,pinned:HORIZON_PIN,elapsed,rims,strip,smoothTick,built,retries});
      if(elapsed===600){
        log('HORIZON RESULT '+result);
        if(pin&&world.tickingAreaManager.hasTickingArea(pin.id))world.tickingAreaManager.removeTickingArea(pin.id);
        system.clearRun(steps);
        test.succeed();
      }else log('HORIZON CHECKPOINT '+result);
      return;
    }
    if(WALK_TICKS>=2400&&streamWindowsEnabled&&elapsed<=80){
      const cx=coord(origin.x),cz=coord(origin.z);
      if(elapsed===10)sampleCone(cx,cz,'initialView');
      if(elapsed===20)player.teleport(origin,{dimension:player.dimension,rotation:{x:5,y:-55}});
      if(elapsed===40)sampleCone(cx,cz,'afterTurn');
      if(elapsed===80)sampleCone(cx,cz,'afterTurnThreeSeconds');
      return;
    }
    if(elapsed%4!==0)return;
    commands++;
    const dx=.86, before=player.location, next={x:before.x+dx,y:150,z:origin.z};
    const cx=coord(next.x),cz=coord(next.z);
    const turn=profileTerrainStages&&WALK_TICKS>=2400&&streamWindowsEnabled?travelTurn(elapsed):null;
    const yaw=turn?.yaw??-55;
    if(done(cx,cz)){
      player.teleport(next,{dimension:player.dimension,rotation:{x:5,y:yaw}});
      blockedRun=0;
    }else{
      blocked++;
      blockedRun++;
      if(blockedRun===25&&!firstStall){
        const owner=anchors.get(player.id), d=player.dimension;
        const state=(x,z)=>({x,z,loaded:loaded(d,x,z),visible:isVisible(x,z),full:done(x,z)});
        firstStall={elapsed,position:{x:before.x,y:before.y,z:before.z},target:state(cx,cz),
          next:state(cx+1,cz),leadKey,leadPending,active:active&&{x:active.x,z:active.z,phase:active.phase},
          speed:owner?.dx,retries};
        log('WALK STALL '+JSON.stringify(firstStall));
      }
    }
    if(yaw!==travelYaw){
      travelYaw=yaw;
      if(!done(cx,cz))player.teleport(before,{dimension:player.dimension,rotation:{x:5,y:yaw}});
    }
    if(turn&&[0,20,60].includes(turn.since))
      sampleCone(coord(player.location.x),coord(player.location.z),'turn-'+turn.label+'-'+turn.since);
    if(Math.abs(cx)>3)leftStarter=true;
    if(elapsed%20===0){
      if(WALK_TICKS>=2400&&streamWindowsEnabled)sampleCone(coord(player.location.x),coord(player.location.z),'travel');
      for(let x=1;x<=4;x++)for(let z=-1;z<=1;z++){
        wanted++;
        if(done(cx+x,cz+z))seen++;
        const ready=isVisible(cx+x,cz+z);
        if(ready)visible++;
        if(elapsed>800){
          tailWanted++;
          if(ready)tailSeen++;
        }
      }
      if(elapsed>800)for(let ahead=1;ahead<=5;ahead++)for(let side=-1;side<=1;side++){
        lookWanted++;
        if(isVisible(cx+ahead,cz+Math.round(ahead*.7)+side))lookReady++;
      }
      if(!done(cx+1,cz))late++;
    }
    if(elapsed%400===0)log('WALK CHECKPOINT '+JSON.stringify({elapsed,visible,wanted,blocked,futureBuilt,futureUsed}));
    if(elapsed<WALK_TICKS+(WALK_TICKS>=2400&&streamWindowsEnabled?80:0))return;
    if(WALK_TICKS>=2400&&streamWindowsEnabled)
      log('WALK CONTROL '+JSON.stringify({replayControl,cameraStripEnabled,splitPopulation,seed:savedSeed(),origin,warmAt,phases,horizonLoads:horizonWindow.loads??0,horizonFailures:horizonWindow.failures??0,distance:Math.round(player.location.x-origin.x),blocked}));
    if(profileTerrainStages){
      log('TERRAIN STAGES '+JSON.stringify(terrainStageReport()));
      log('HORIZON DISTANCE '+JSON.stringify({replayControl,byRing,turns}));
    }
    log('WALK COVERAGE '+JSON.stringify({mode:writerMode,seed:world.getDynamicProperty(SEED),commands,blocked,seen,visible,wanted,tailSeen,tailWanted,lookReady,lookWanted,useCameraCone,late,futureBuilt,futureUsed,allowFuture,
      leftStarter,firstStall,streamWindowsEnabled,nearLoads:nearWindow.loads??0,horizonLoads:horizonWindow.loads??0,nearFailures:nearWindow.failures??0,horizonFailures:horizonWindow.failures??0,distance:Math.round(player.location.x-origin.x),leadUsed:leadLoads}));
    system.clearRun(steps);
    test.succeed();
  },1);
}).structureName('grwalk:marker').maxTicks(GAMETEST_TICKS);
""".replace("WALK_TICKS","2400" if long_run else "500").replace("GAMETEST_TICKS","6200" if long_run else "3400"))
