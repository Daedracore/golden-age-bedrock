import { world, system, BlockVolume } from "@minecraft/server";
world.afterEvents.worldLoad.subscribe(() => system.run(async () => {
    const d = world.getDimension("overworld"), m = world.tickingAreaManager;
    const [X, Z] = world.seed === "1024" ? [-608, -224] : [-32, -224];
    try {
        await m.createTickingArea("sample", { dimension: d, from: { x: X - 64, y: 64, z: Z - 64 }, to: { x: X + 63, y: 64, z: Z + 63 } });
        system.runJob((function* () {
            try {
                for (let x = X - 64; x < X + 64; x += 16)
                    for (let z = Z - 64; z < Z + 64; z += 16) {
                        const v = new BlockVolume({ x, y: 64, z }, { x: x + 15, y: 111, z: z + 15 });
                        const row = [];
                        for (const id of ["stone", "grass_block", "dirt", "air"]) {
                            const hits = d.getBlocks(v, { includeTypes: ["minecraft:" + id] });
                            const masks = new Uint16Array(48 * 16);
                            for (const l of hits.getBlockLocationIterator())
                                masks[(l.y - 64) * 16 + l.z - z] |= 1 << (l.x - x);
                            row.push([...masks].map(n => n.toString(36)).join("."));
                            yield;
                        }
                        console.warn("HILL", x, z, row.join("/"));
                    }
                console.warn("MEASURE done");
            }
            catch (e) {
                console.warn("FAULT", String(e));
            }
            finally {
                m.removeTickingArea("sample");
            }
        })());
    }
    catch (e) {
        console.warn("FAULT", String(e));
    }
}));
