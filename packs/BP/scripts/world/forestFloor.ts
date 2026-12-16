import { BlockVolume, system, world } from "@minecraft/server";
import type { Dimension } from "@minecraft/server";
import { runCatching } from "../core/errorReporter.js";

const ids = (names: string[]) => names.map(id => "minecraft:" + id);
const plants = ids([
    "waterlily", "blue_orchid", "bamboo", "bamboo_sapling", "vine", "cocoa", "sweet_berry_bush", "large_fern",
    "lilac", "peony", "rose_bush", "sunflower", "cornflower", "lily_of_the_valley",
    "azure_bluet", "allium", "oxeye_daisy", "red_tulip", "pink_tulip", "orange_tulip",
    "white_tulip", "melon_block", "brown_mushroom_block", "red_mushroom_block", "mushroom_stem"
]);
// Restore the surrounding water when removing submerged reef growth.
const aquatic = ids(["seagrass", "kelp", ...["tube", "brain", "bubble", "fire", "horn"].flatMap(color =>
    ["coral", "coral_fan", "coral_wall_fan", "coral_block"].map(part => color + "_" + part)
)]);
const soils = ids(["podzol", "coarse_dirt", "dirt_with_roots", "mycelium"]);
const protectedTypes = new Set([...plants, ...aquatic, ...soils]);
const cover = new Set(ids(["air", "short_grass", "fern", "snow_layer", "poppy", "dandelion",
    "brown_mushroom", "red_mushroom", "sapling", "deadbush"]));

function restoreSoil(dim: Dimension, box: BlockVolume): void {
    const matches = dim.getBlocks(box, { includeTypes: soils });
    for (const pos of matches.getBlockLocationIterator()) {
        const above = dim.getBlock({ x: pos.x, y: pos.y + 1, z: pos.z });
        if (!above) throw new Error("Unloaded soil column");
        dim.setBlockType(pos, cover.has(above.typeId) ? "minecraft:grass_block" : "minecraft:dirt");
    }
}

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
        const start = { x: x * 16, y: 32, z: z * 16 };
        if (!dim.isChunkLoaded(start)) return false;
        const box = new BlockVolume(start, { x: start.x + 15, y: 159, z: start.z + 15 });
        // Flowers reach Y13. Keep each native fill within 32,768 cells.
        for (const y of [0, 128]) {
            const band = new BlockVolume({ ...start, y }, { x: start.x + 15, y: y + 127, z: start.z + 15 });
            dim.fillBlocks(band, "minecraft:air", { blockFilter: { includeTypes: plants } });
        }
        // Seagrass also generates in hillside ponds above sea level.
        const ocean = new BlockVolume({ ...start, y: 0 }, { x: start.x + 15, y: 127, z: start.z + 15 });
        dim.fillBlocks(ocean, "minecraft:water", { blockFilter: { includeTypes: aquatic } });
        restoreSoil(dim, box);
    }
    world.setDynamicProperty(key, bits.slice(0, index) + (value | mask).toString(16) + bits.slice(index + 1));
    return true;
}

world.afterEvents.playerPlaceBlock.subscribe(({ block, dimension }) => {
    if (dimension.id === "minecraft:overworld" && protectedTypes.has(block.typeId)) {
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
