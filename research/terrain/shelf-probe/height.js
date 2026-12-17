import {world,system,BlockVolume} from "@minecraft/server";
world.afterEvents.worldLoad.subscribe(()=>system.run(async()=>{
 const d=world.getDimension("overworld"),m=world.tickingAreaManager;
 let i=0;
 for(const [x,z] of [[-32,-32],[-640,-256],[256,-1024],[-256,-128],[-704,-1792]]){
 const name='compare'+i++;
 try{
 await m.createTickingArea(name,{dimension:d,from:{x,y:0,z},to:{x:x+63,y:255,z:z+63}});
 let hash=0, heights=[], count=0;
 for(let u=x;u<x+64;u+=16){
 const box=new BlockVolume({x:u,y:0,z},{x:u+15,y:159,z:z+63});
 for(const p of d.getBlocks(box,{includeTypes:["minecraft:stone","minecraft:grass_block","minecraft:dirt","minecraft:sand","minecraft:gravel","minecraft:sandstone","minecraft:granite","minecraft:diorite","minecraft:andesite"]}).getBlockLocationIterator()){
 let j=(p.x-x)*64+p.z-z;
 heights[j]=Math.max(heights[j]||0,p.y); count++;
 hash=(Math.imul(hash,31)+p.y*4096+j)|0;
 }
 await system.waitTicks(1)}
 for(let j=0;j<4096;j+=128)console.warn("SHAPE",x,z,count,hash,j,JSON.stringify(heights.slice(j,j+128)));
 }catch(e){console.warn("FAIL",String(e))}
 finally{if(m.hasTickingArea(name))m.removeTickingArea(name)}
 await system.waitTicks(5)
 }
 console.warn("FINISH53")
}));
