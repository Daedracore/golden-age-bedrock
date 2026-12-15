import { world, system, BlockVolume } from "@minecraft/server";
world.afterEvents.worldLoad.subscribe(() => system.run(async () => {
    const d = world.getDimension("overworld"), m = world.tickingAreaManager;
    const sites = world.seed === "1024" ? [[352, -32], [-224, -96], [0, 0], [-96, -672]] : [[672, -2528]];
    for (const [X, Z] of sites) {
        try {
            await m.createTickingArea("sample", { dimension: d, from: { x: X - 64, y: 64, z: Z - 64 }, to: { x: X + 63, y: 64, z: Z + 63 } });
            const stats = {}, biomes = {};
            for (let x = X - 64; x < X + 64; x += 16)
                for (let z = Z - 64; z < Z + 64; z += 16) {
                    const v = new BlockVolume({ x, y: 48, z }, { x: x + 15, y: 175, z: z + 15 });
                    const id = d.getBiome({ x, y: 68, z }).id.slice(10);
                    biomes[id] = (biomes[id] || 0) + 1;
                    const hits = d.getBlocks(v, { includeTypes: ["oak", "acacia", "birch", "spruce", "dark_oak", "jungle"].map(t => "minecraft:" + t + "_log") });
                    for (const loc of hits.getBlockLocationIterator()) {
                        const b = d.getBlock(loc), key = b.typeId.slice(10, -4) + (b.permutation.getState("pillar_axis") === "y" ? "" : "H");
                        stats[key] = (stats[key] || 0) + 1;
                        if (!["minecraft:dirt", "minecraft:grass_block", "minecraft:podzol"].includes(b.below().typeId))
                            continue;
                        const add = k => stats[k] = (stats[k] || 0) + 1;
                        if (key.endsWith("H")) {
                            add("groundH");
                            continue;
                        }
                        let h = 1;
                        while (h < 40 && b.above(h).typeId === b.typeId)
                            h++;
                        if (h < 3)
                            continue;
                        add(key + "Roots");
                        if ([b.east(), b.south(), b.east()?.south()].every(a => a?.typeId === b.typeId))
                            add("wide");
                        if (b.above(h).typeId.endsWith("_leaves"))
                            add("straightLeaf");
                    }
                }
            console.warn("SITE", X, Z, JSON.stringify(biomes), JSON.stringify(stats));
        }
        catch (e) {
            console.warn("FAIL", String(e));
        }
        finally {
            if (m.hasTickingArea("sample"))
                m.removeTickingArea("sample");
        }
    }
    console.warn("MEASURE done");
}));
