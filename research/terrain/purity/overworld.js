// Inject only in a disposable, no-player copy of a packaged world.
import {system, BlockVolume, BlockTypes, world} from "@minecraft/server";
import {BETA_BLOCK_IDS} from "./policy/betaRegistry.js";
import {visitForest} from "./world/forestFloor.js";

const samples = {
    1024: [[0,0],[352,-32],[-1248,96],[1760,992],[-672,-1760],[-864,-224],[-224,-96],
        [-608,-224],[288,-992],[568,-328],[-336,-176],[146,-766],[88,392],[2392,1928],
        [-632,-616],[8,-376],[-1752,3144],[-8840,9080],[552,728],[672,-288],[-1120,-1056]],
    12345: [[864,-1696],[-288,928],[672,-2528],[0,0],[-992,-544],[-864,32],[-2656,-1632],
        [-1632,-1632],[-416,-480],[-544,-608]],
    24680: [[-1312,480],[-2784,-1632],[-96,-96],[-544,-608],[-2464,-2656],[-864,-864],
        [-2592,-352],[672,-1248],[-1504,928],[3552,-2208],[-1888,-160]]
};

world.afterEvents.worldLoad.subscribe(() => system.run(async () => {
    const d = world.getDimension("overworld");
    const manager = world.tickingAreaManager;
    const excludeTypes = BlockTypes.getAll().map(t => t.id)
        .filter(id => BETA_BLOCK_IDS.has(id) || id === "minecraft:air" || id.startsWith("ga:"));
    for (const [X,Z] of samples[Number(world.seed)]) {
        try {
            const x = Math.floor(X / 16) * 16 - 32, z = Math.floor(Z / 16) * 16 - 32;
            const from = {x, y:0, z}, to = {x:x+63, y:255, z:z+63};
            await manager.createTickingArea("audit", {dimension:d, from, to});
            let ms = 0;
            const counts = {}, first = {};
            for (let a=x; a<x+64; a+=16) {
                for (let b=z; b<z+64; b+=16) {
                    const tick = Date.now();
                    if (!visitForest(d,a/16,b/16)) throw Error("skipped chunk");
                    ms += Date.now() - tick;
                    for (const y of [0,128]) {
                        const box = new BlockVolume({x:a,y,z:b},{x:a+15,y:y+127,z:b+15});
                        for (const pos of d.getBlocks(box,{excludeTypes}).getBlockLocationIterator()) {
                            const k = d.getBlock(pos).typeId.replace(/^minecraft:/,"");
                            counts[k] = (counts[k] || 0) + 1;
                            first[k] ??= [pos.x,pos.y,pos.z];
                        }
                    }
                }
                await system.waitTicks(1);
            }
            const mobs = [...new Set(d.getEntities({location:{x:X,y:63,z:Z}, maxDistance:48}).map(e=>e.typeId))];
            console.warn("AUDIT",JSON.stringify({X,Z,biome:d.getBiome({x:X,y:64,z:Z}).id,counts,first,mobs,ms}));
        } catch (e) {
            console.warn("FAIL",String(e));
        } finally {
            if (manager.hasTickingArea("audit")) manager.removeTickingArea("audit");
        }
    }
    console.warn("FINISH53");
}));
