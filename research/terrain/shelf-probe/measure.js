import {world, system, BlockVolume} from "@minecraft/server";

world.afterEvents.worldLoad.subscribe(() => system.run(async () => {
    const d = world.getDimension("overworld");
    const manager = world.tickingAreaManager;
    const from = {x:-640, y:0, z:-256}, to = {x:-577, y:255, z:-193};
    try {
        await manager.createTickingArea("shelf", {dimension:d, from, to});
        const box = new BlockVolume({...from, y:69}, {...to, y:79});
        let count = 0, contact = 0, underside = 0;
        for (const pos of d.getBlocks(box, {includeTypes:["minecraft:gold_block"]}).getBlockLocationIterator()) {
            count++;
            const block = d.getBlock(pos);
            if (block.below().isAir) underside++;
            if ([block.above(), block.below(), block.north(), block.south(), block.east(), block.west()]
                .some(b => ["minecraft:stone","minecraft:dirt","minecraft:grass_block","minecraft:gravel"].includes(b.typeId))) contact++;
        }
        console.warn("SHELF", String(world.seed), count, contact, underside);
    } catch (e) { console.warn("FAIL", String(e)); }
    finally {
        if (manager.hasTickingArea("shelf")) manager.removeTickingArea("shelf");
        console.warn("FINISH53");
    }
}));
