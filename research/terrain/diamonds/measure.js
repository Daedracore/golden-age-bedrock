import { world, system, BlockVolume } from "@minecraft/server";
world.afterEvents.worldLoad.subscribe(() => system.run(async () => {
    const d = world.getDimension("overworld"), m = world.tickingAreaManager;
    try {
        await m.createTickingArea("sample", { dimension: d, from: { x: -80, y: 10, z: -80 }, to: { x: 79, y: 10, z: 79 } });
        const ids = ["minecraft:diamond_ore", "minecraft:deepslate_diamond_ore"];
        for (let x = -64; x < 64; x += 16)
            for (let z = -64; z < 64; z += 16) {
                const v = new BlockVolume({ x, y: 0, z }, { x: x + 15, y: 63, z: z + 15 });
                const hits = d.getBlocks(v, { includeTypes: ids });
                const row = [];
                for (const l of hits.getBlockLocationIterator()) {
                    const b = d.getBlock(l);
                    const faces = [b.above(), b.north(), b.south(), b.east(), b.west()];
                    if (l.y > 0)
                        faces.push(b.below());
                    row.push([l.x, l.y, l.z, ids.indexOf(b.typeId), +faces.some(f => f.isAir), +faces.some(f => f.typeId === "minecraft:lava")]);
                }
                console.warn("DIAM", x, z, JSON.stringify(row));
            }
        console.warn("MEASURE done");
    }
    catch (e) {
        console.warn("FAULT", String(e));
    }
}));
