import { BlockVolume, system, world } from "@minecraft/server";
import type { Dimension } from "@minecraft/server";
import { runCatching } from "../core/errorReporter.js";

const plants = ["bamboo", "bamboo_sapling", "vine", "cocoa", "sweet_berry_bush"].map(id => "minecraft:" + id);
const nearby = Array.from({ length: 25 }, (_, i) => ({ x: i % 5 - 2, z: Math.floor(i / 5) - 2 }))
    .sort((a, b) => a.x ** 2 + a.z ** 2 - b.x ** 2 - b.z ** 2);

// One persistent bit per chunk, grouped in 32x32 regions. No eviction of visited marks.
export function visitForest(dim: Dimension, x: number, z: number, protect = false): boolean {
    const key = `ga:forest_${Math.floor(x / 32)}_${Math.floor(z / 32)}`;
    const stored = world.getDynamicProperty(key);
    const bits = typeof stored === "string" ? stored : "0".repeat(256);
    const index = (z & 31) * 8 + ((x & 31) >> 2);
    const mask = 1 << (x & 3);
    const value = parseInt(bits[index], 16);
    if (value & mask) return false;
    if (!protect) {
        const start = { x: x * 16, y: 48, z: z * 16 };
        if (!dim.isChunkLoaded(start)) return false;
        const box = new BlockVolume(start, { x: start.x + 15, y: 159, z: start.z + 15 });
        dim.fillBlocks(box, "minecraft:air", { blockFilter: { includeTypes: plants } });
    }
    world.setDynamicProperty(key, bits.slice(0, index) + (value | mask).toString(16) + bits.slice(index + 1));
    return true;
}

world.afterEvents.playerPlaceBlock.subscribe(({ block, dimension }) => {
    if (dimension.id === "minecraft:overworld" && plants.includes(block.typeId)) {
        visitForest(dimension, Math.floor(block.x / 16), Math.floor(block.z / 16), true);
    }
});

world.afterEvents.worldLoad.subscribe(() => {
    // Avoid sweeping established worlds when the global add-on is activated manually.
    const enabled = "ga:forestEnabled";
    if (world.getDynamicProperty(enabled) === undefined) world.setDynamicProperty(enabled, world.getAbsoluteTime() < 600);
    if (!world.getDynamicProperty(enabled)) return;
    let cursor = 0;
    system.runInterval(() => runCatching({ system: "forest", operation: "visit" }, () => {
        const players = world.getDimension("overworld").getPlayers();
        if (!players.length) return;
        const player = players[cursor++ % players.length];
        const { x, z } = player.location;
        for (const offset of nearby) {
            if (visitForest(player.dimension, Math.floor(x / 16) + offset.x, Math.floor(z / 16) + offset.z)) break;
        }
    }), 1);
});
