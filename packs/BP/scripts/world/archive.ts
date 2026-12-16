import { system, world, CommandPermissionLevel, CustomCommandStatus, Player, BlockVolume, BlockPermutation } from "@minecraft/server";

const ID = "goldenage:archive";
const RETURN = "goldenage:archive_return";
let busy = false;

async function enter(player: Player) {
    if (busy || player.dimension.id === ID) return;
    busy = true;
    const area = "ga_archive_mvp";
    try {
        const dim = world.getDimension(ID);
        await world.tickingAreaManager.createTickingArea(area, {
            dimension: dim, from: { x: 0, y: 63, z: 0 }, to: { x: 15, y: 71, z: 15 }
        });
        const fill = (x: number, y: number, z: number, X: number, Y: number, Z: number, block: string) =>
            dim.fillBlocks(new BlockVolume({ x, y, z }, { x: X, y: Y, z: Z }), BlockPermutation.resolve(block));
        if (!world.getDynamicProperty("goldenage:archive_built")) {
            fill(0, 64, 0, 15, 70, 15, "minecraft:oak_planks");
            fill(1, 65, 1, 14, 69, 14, "minecraft:air");
            for (const x of [1, 5, 10, 14]) {
                fill(x, 65, 2, x, 68, 6, "minecraft:bookshelf");
                fill(x, 65, 9, x, 68, 13, "minecraft:bookshelf");
            }
            for (const x of [3, 12]) {
                dim.setBlockType({ x, y: 65, z: 7 }, "minecraft:torch");
            }
            world.setDynamicProperty("goldenage:archive_built", true);
        }
        player.setDynamicProperty(RETURN, JSON.stringify({ dimension: player.dimension.id, ...player.location }));
        player.teleport({ x: 8.5, y: 65, z: 8.5 }, { dimension: dim });
    } catch (error) {
        player.sendMessage("Archive test failed: " + String(error));
    } finally {
        try { world.tickingAreaManager.removeTickingArea(area); } catch { /* area may not exist */ }
        busy = false;
    }
}

function leave(player: Player) {
    try {
        const saved = player.getDynamicProperty(RETURN);
        if (player.dimension.id !== ID || typeof saved !== "string") return;
        const target = JSON.parse(saved) as { dimension: string; x: number; y: number; z: number };
        player.teleport(target, { dimension: world.getDimension(target.dimension) });
    } catch (error) { player.sendMessage("Archive return failed: " + String(error)); }
}

system.beforeEvents.startup?.subscribe(({ customCommandRegistry }) => {
    for (const [name, action] of [["ga:archive", enter], ["ga:return", leave]] as const) {
        customCommandRegistry.registerCommand({
            name, description: "Archive compatibility test", permissionLevel: CommandPermissionLevel.GameDirectors
        }, (origin) => {
            const player = origin.sourceEntity;
            if (!(player instanceof Player)) return { status: CustomCommandStatus.Failure };
            system.run(() => { void action(player); });
            return { status: CustomCommandStatus.Success };
        });
    }
});
