import {world,system,BlockVolume} from "@minecraft/server";
world.afterEvents.worldLoad.subscribe(()=>system.run(async()=>{
 const d=world.getDimension("overworld"),m=world.tickingAreaManager;
 try{
 await m.createTickingArea("sample",{dimension:d,from:{x:-64,y:64,z:-64},to:{x:63,y:64,z:63}});
 const ids="deepslate_diamond_ore deepslate_gold_ore deepslate_iron_ore tall_grass short_grass fern large_fern copper_ore emerald_ore coal_ore iron_ore gold_ore lapis_ore diamond_ore redstone_ore granite andesite diorite tuff deepslate grass_block dandelion poppy glow_lichen".split(" ");
 const stats={};
 system.runJob((function*(){
 try{
 for(const id of ids){
 let count=0,min=256,max=-1,high=0;
 for(let x=-64;x<64;x+=16) for(let z=-64;z<64;z+=16){
 const v=new BlockVolume({x,y:0,z},{x:x+15,y:127,z:z+15});
 const hits=d.getBlocks(v,{includeTypes:["minecraft:"+id]});
 count+=hits.getCapacity();
 if(id.endsWith("_ore"))for(const {y} of hits.getBlockLocationIterator()){min=Math.min(y,min);max=Math.max(y,max);if(y>=({coal_ore:128,iron_ore:64,gold_ore:32,diamond_ore:16,redstone_ore:16,lapis_ore:32}[id]??256))high++}
 yield;
 }
 stats[id]=id.endsWith("_ore")?[count,min,max,high]:count;
 }
 console.warn("MEASURE",world.seed,JSON.stringify(d.heightRange),JSON.stringify(stats));
 }catch(e){console.warn("FAULT",String(e))}finally{m.removeTickingArea("sample")}
 })());
 }catch(e){console.warn("FAULT",String(e))}
}));

world.afterEvents.worldLoad.subscribe(()=>system.run(()=>{
 try{
 const mgr=world.getLootTableManager(),missing=[],items=new Set();
 for(const id of ["chests/stronghold_corridor", "chests/pillager_outpost", "chests/buriedtreasure", "chests/underwater_ruin_big", "chests/underwater_ruin_small", "chests/shipwrecktreasure", "chests/village_blacksmith", "chests/igloo_chest", "chests/village_two_room_house", "chests/shipwreck", "chests/jungle_temple", "chests/abandoned_mineshaft", "chests/shipwrecksupply", "chests/simple_dungeon", "chests/stronghold_library", "chests/ruined_portal", "chests/desert_pyramid", "chests/woodland_mansion", "chests/monster_room", "chests/stronghold_crossing", "chests/village/village_fletcher", "chests/village/village_shepherd", "chests/village/village_savanna_house", "chests/village/village_mason", "chests/village/village_cartographer", "chests/village/village_snowy_house", "chests/village/village_tannery", "chests/village/village_toolsmith", "chests/village/village_taiga_house", "chests/village/village_desert_house", "chests/village/village_armorer", "chests/village/village_temple", "chests/village/village_butcher", "chests/village/village_weaponsmith", "chests/village/village_plains_house"]){
 const t=mgr.getLootTable(id);
 if(!t){missing.push(id);continue;}
 for(let i=0;i<5;i++) for(const item of mgr.generateLootFromTable(t)??[]) items.add(item.typeId);
 }
 console.warn("LOOTS",JSON.stringify(missing),JSON.stringify([...items]));
 }catch(e){console.warn("LOOTERR",String(e))}
}));