import {world,system} from "@minecraft/server";

// Read only. No terrain writes, persistent properties or forced chunk loads.
world.afterEvents.playerSpawn.subscribe(({player,initialSpawn})=>{
    if (!initialSpawn) return;
    system.runTimeout(()=>{
        if(!player.isValid) return;
        const d=world.getDimension("overworld");
        const {min,max}=d.heightRange;
        const {x,z}=player.location;
        const p={x:Math.floor(x),y:64,z:Math.floor(z)};
        player.sendMessage("Golden Age probe | seed "+world.seed+" | Y "+min+" to "+(max-1));
        try {
            player.sendMessage("Spawn column "+p.x+","+p.z+" | biome at 64 "+d.getBiome(p).id+" | Y0 "+d.getBlock({...p,y:0})?.typeId);
        } catch { player.sendMessage("Column unavailable. Rejoin in the Overworld."); }
    },60);
});
