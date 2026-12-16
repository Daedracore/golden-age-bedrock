import {world,system} from "@minecraft/server";
world.afterEvents.worldLoad.subscribe(()=>system.run(async()=>{
 const d=world.getDimension("overworld"),m=world.tickingAreaManager;
 try{
 await m.createTickingArea("ga_grid",{dimension:d,from:{x:-32,y:64,z:-32},to:{x:31,y:64,z:31}});
 let markers=[],heights=[];
 for(let z=-24;z<=24;z+=16) for(let x=-24;x<=24;x+=16){
 const top=d.getTopmostBlock({x,z});
 markers.push(top?.typeId==="minecraft:gold_block"?top.y:-1);
 heights.push(d.getTopmostBlock({x:x+2,z})?.y);
 }
 console.warn("GRID",world.seed,markers.join(","),heights.join(","));
 }catch(e){console.warn("FAULT",String(e))}
 finally{if(m.hasTickingArea("ga_grid"))m.removeTickingArea("ga_grid")}
}));