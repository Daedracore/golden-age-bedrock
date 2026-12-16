import { world, system, BlockVolume } from "@minecraft/server";
const types = { 0: "air", 1: "stone", 2: "grass_block", 3: "dirt", 7: "bedrock", 9: "water flowing_water", 11: "lava flowing_lava", 12: "sand", 13: "gravel", 14: "gold_ore", 15: "iron_ore", 16: "coal_ore", 21: "lapis_ore", 24: "sandstone", 48: "mossy_cobblestone", 52: "mob_spawner", 56: "diamond_ore", 66: "rail", 73: "redstone_ore", 98: "stone_bricks", 120: "end_portal_frame", 170: "hay_block", 201: "granite diorite andesite deepslate tuff copper_ore emerald_ore", 202: "glow_lichen amethyst_block calcite smooth_basalt pointed_dripstone dripstone_block", 203: "oak_planks" };
world.afterEvents.worldLoad.subscribe(() => system.run(async () => {
    const d = world.getDimension("overworld"), m = world.tickingAreaManager;
    try {
        await m.createTickingArea("sample", { dimension: d, from: { x: -64, y: 64, z: -64 }, to: { x: 63, y: 64, z: 63 } });
        system.runJob((function* () {
            try {
                for (let x = -64; x < 64; x += 16)
                    for (let z = -64; z < 64; z += 16) {
                        const v = new BlockVolume({ x, y: 0, z }, { x: x + 15, y: 127, z: z + 15 });
                        const a = new Uint8Array(32768).fill(255);
                        for (const [id, names] of Object.entries(types)) {
                            for (const l of d.getBlocks(v, { includeTypes: names.split(" ").map(n => "minecraft:" + n) }).getBlockLocationIterator())
                                a[((l.x - x) * 16 + l.z - z) * 128 + l.y] = +id;
                        }
                        let r = [];
                        for (let i = 0, j; i < a.length; i = j) {
                            j = i + 1;
                            while (j < a.length && a[i] === a[j])
                                j++;
                            r.push(((j - i) * 256 + a[i]).toString(36));
                        }
                        console.warn("SCAN", x, z, r.join("."));
                        yield;
                    }
                console.warn("MEASURE done");
            }
            catch (e) {
                console.warn("FAULT", String(e));
            }
        })());
    }
    catch (e) {
        console.warn("FAULT", String(e));
    }
}));
