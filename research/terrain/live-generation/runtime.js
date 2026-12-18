import {BlockPermutation,BlockVolume,system,world} from '@minecraft/server';
import {betaSeed} from './java-random.js';
import {BetaTerrain,blockIndex} from './terrain.js';
import {BetaCaves} from './caves.js';
import {coalesce} from './volumes.js';
import {completionKey,completed,mark,near} from './chunk-state.js';

const ID='goldenrock:beta_live', SEED='grlive:seed', RETURN='grlive:return';
const names={
  1:'stone',2:'grass_block',3:'dirt',7:'bedrock',9:'water',10:'lava',
  12:'sand',13:'gravel',24:'sandstone',79:'ice'
};
const wait=()=>new Promise(resolve=>system.runTimeout(resolve,1));
const log=(x)=>console.warn('[Goldenrock live] '+x);
const say=(p,x)=>{if(p?.isValid)p.sendMessage('§6Goldenrock §r'+x);};
const coord=v=>Math.floor(v/16);
const time=()=>Date.now();
const permutations=new Map();
let generator,active,bootstrap;
let built=0,retries=0;
const anchors=new Map();

function done(x,z) {
  const {region,digit,mask}=completionKey(x,z);
  return completed(world.getDynamicProperty(region),digit,mask);
}
function doneCommit(x,z) {
  const {region,digit,mask}=completionKey(x,z);
  world.setDynamicProperty(region,mark(world.getDynamicProperty(region),digit,mask));
  built++;
}
function selectSeed(input) {
  const parsed=betaSeed(input).toString();
  const saved=world.getDynamicProperty(SEED);
  if(saved!==undefined&&saved!==parsed)throw Error('This save already has a different Beta seed. Use a new disposable world.');
  if(saved===undefined)world.setDynamicProperty(SEED,parsed);
  return parsed;
}
function core() {
  const seed=world.getDynamicProperty(SEED);
  if(typeof seed!=='string') return;
  if(!generator){
    const value=BigInt(seed), terrain=new BetaTerrain(value), caves=new BetaCaves(value);
    generator=(x,z)=>caves.carve(x,z,terrain.surface(x,z));
  }
  return generator;
}
function writerData(x,z) {
  const beta=core()(x,z), blocks=new Uint8Array(32768);
  for(let a=0;a<16;a++) for(let b=0;b<16;b++) for(let y=0;y<128;y++){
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
function point(cx,cz,x,y,z){return{x:cx*16+x,y,z:cz*16+z};}
function* plan(p) {
  for(const box of coalesce(writerData(p.x,p.z)))yield box;
}
function write(d,p,box) {
  const {x,y,z,x1,y1,z1,id}=box;
  let permutation=permutations.get(id);
  if(!permutation){
    permutation=BlockPermutation.resolve('minecraft:'+names[id]);
    permutations.set(id,permutation);
  }
  const a=point(p.x,p.z,x,y,z),b=point(p.x,p.z,x1,y1,z1);
  d.fillBlocks(new BlockVolume(a,b),permutation);
}
function step(d,candidates,budget=6) {
  const start=time();
  try {
    while(time()-start<budget) {
      if(!active){
        const next=candidates.find(p=>!done(p.x,p.z)&&loaded(d,p.x,p.z));
        if(!next)return;
        active={...next,work:plan(next),pending:undefined};
      }
      const p=active;
      if(!loaded(d,p.x,p.z)){active=undefined;retries++;return;}
      p.pending??=p.work.next();
      if(p.pending.done){doneCommit(p.x,p.z);active=undefined;continue;}
      write(d,p,p.pending.value);
      p.pending=undefined;
    }
  } catch(e) {
    active=undefined;
    retries++;
    log('writer stopped: '+e);
    throw e;
  }
}
function view(d) {
  const locations=[];
  const players=world.getAllPlayers();
  const ids=new Set();
  for(const p of players){
    if(p.dimension.id!==ID)continue;
    ids.add(p.id);
    const pos=p.location, cx=coord(pos.x),cz=coord(pos.z);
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
    let vx=0,vz=0;
    if(anchor) {
      vx=Math.sign(pos.x-anchor.last.x);vz=Math.sign(pos.z-anchor.last.z);
      anchor.last=pos;
      if((p.isOnGround||p.isSwimming)&&pos.y>=1)anchor.safe=pos;
    }
    locations.push(...near(cx,cz,vx,vz));
  }
  for(const id of anchors.keys())if(!ids.has(id))anchors.delete(id);
  return locations.sort((a,b)=>a.score-b.score);
}
function scanLanding(d, cx,cz) {
  const avoid=new Set(['minecraft:air','minecraft:water','minecraft:flowing_water','minecraft:lava','minecraft:flowing_lava','minecraft:ice']);
  for(const {x:ax,z:az} of near(cx,cz,0,0,1)) {
    if(!done(ax,az))continue;
    for(let x=3;x<14;x+=2)for(let z=3;z<14;z+=2)for(let y=125;y>55;y--){
      const pos=point(ax,az,x,y,z);
      const type=d.getBlock(pos)?.typeId;
      if(!type||avoid.has(type))continue;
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
async function construct(d,targets,maxTicks=900) {
  const start=system.currentTick;
  while(targets.some(p=>!done(p.x,p.z))){
    if(system.currentTick-start>=maxTicks)throw Error('Terrain did not finish loading');
    step(d,targets);
    await wait();
  }
  return system.currentTick-start;
}
async function enter(p,input) {
  if(p.dimension.id===ID||bootstrap)return;
  const seed=selectSeed(input||'gargamel');
  const d=world.getDimension(ID);
  const from={...p.location,dimension:p.dimension.id};
  say(p,'Generating seed '+seed+'. This first load may take a moment.');
  bootstrap=true;
  try {
    // Keep the first chunk coordinates predictable for comparing beta landmarks.
    const candidates=near(0,0,0,0,1);
    await area(d,'grlive_boot','-16 64 -16 31 64 31',async()=>{
      await construct(d,candidates);
      const landing=scanLanding(d,0,0);
      if(!landing)throw Error('No safe dry spawn near the origin for this seed.');
      if(!p.isValid||p.dimension.id!==from.dimension)return;
      p.setDynamicProperty(RETURN,JSON.stringify(from));
      anchors.set(p.id,{safe:landing,last:landing});
      p.teleport(landing,{dimension:d});
      await wait();await wait();
      say(p,'Live Beta terrain. Caves are in; trees and ore population are not. Type /scriptevent grlive:exit to leave.');
    });
  } finally {bootstrap=false;}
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
      log(JSON.stringify({seed,cx,ticks,chunksWritten:built-prior,checked,hash:hash>>>0,retained,retries}));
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
  if(bootstrap||typeof world.getDynamicProperty(SEED)!=='string')return;
  const d=world.getDimension(ID),queue=view(d);
  if(queue.length) {
    try{step(d,queue);}
    catch(e){log('Tick error '+e);}
  }
},1);
system.afterEvents.scriptEventReceive.subscribe(e=>{
  if(!e.id.startsWith('grlive:'))return;
  const p=e.sourceEntity?.typeId==='minecraft:player'?e.sourceEntity:undefined;
  system.run(async()=>{
    try {
      if(p&&e.id==='grlive:enter') await enter(p,e.message.trim());
      else if(p&&e.id==='grlive:exit') exit(p);
      else if(!e.sourceEntity&&e.id==='grlive:probe')await probe(e.message);
      else if(!e.sourceEntity&&e.id==='grlive:nether')await nether();
      else if(!e.sourceEntity&&e.id==='grlive:walkprobe')await walkProbe(e.message);
    }catch(e){log('ERROR '+e+' '+e.stack);say(p,String(e));}
  });
});
system.run(()=>log('LOADED'));
