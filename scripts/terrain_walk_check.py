"""Run a player-paced terrain walk on Bedrock Dedicated Server (disposable world only)."""
import json
import struct


def walk_probe_assets(bp,mode,long_run=False,ahead=False,camera=False):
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
    with (bp/"scripts"/"world"/"terrain"/"runtime.js").open("a") as script:
        script.write("\nwriterMode="+json.dumps(mode)+"; allowFuture="+json.dumps(ahead)+"; useCameraCone="+json.dumps(camera)+";\n")
        script.write("""
import { register } from '@minecraft/server-gametest';
register('grwalk','stream',test=>{
  const player=test.spawnSimulatedPlayer({x:0,y:1,z:0},'GoldenrockWalker');
  let origin,seen=0,visible=0,wanted=0,blocked=0,commands=0,late=0,elapsed=0,leftStarter=false,tailSeen=0,tailWanted=0,lookReady=0,lookWanted=0,blockedRun=0,firstStall;
  const steps=system.runInterval(()=>{
    if(!player.isValid){system.clearRun(steps);return;}
    if(player.dimension.id!==ID)return;
    if(!origin)origin={...player.location};
    elapsed++;
    if(elapsed%4!==0)return;
    commands++;
    const dx=.86, before=player.location, next={x:before.x+dx,y:150,z:origin.z};
    const cx=coord(next.x),cz=coord(next.z);
    if(done(cx,cz)){
      player.teleport(next,{dimension:player.dimension,rotation:{x:5,y:-55}});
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
    if(Math.abs(cx)>3)leftStarter=true;
    if(elapsed%20===0){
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
    if(elapsed<WALK_TICKS)return;
    log('WALK COVERAGE '+JSON.stringify({mode:writerMode,seed:world.getDynamicProperty(SEED),commands,blocked,seen,visible,wanted,tailSeen,tailWanted,lookReady,lookWanted,useCameraCone,late,futureBuilt,futureUsed,allowFuture,
      leftStarter,firstStall,distance:Math.round(player.location.x-origin.x),leadUsed:leadLoads}));
    system.clearRun(steps);
    test.succeed();
  },1);
}).structureName('grwalk:marker').maxTicks(GAMETEST_TICKS);
""".replace("WALK_TICKS","2400" if long_run else "500").replace("GAMETEST_TICKS","3200" if long_run else "1300"))
