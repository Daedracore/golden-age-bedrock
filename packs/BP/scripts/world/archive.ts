import { system, world, CommandPermissionLevel, CustomCommandStatus, Player, BlockVolume, BlockPermutation } from "@minecraft/server";

const ID = "goldenage:archive";
const RETURN = "goldenage:archive_return";
let busy = false;

const SIZE = 16;
function generate(dim: ReturnType<typeof world.getDimension>, cx: number, cz: number) {
    const key = "ga:archive_v2_" + cx + "_" + cz;
    if (world.getDynamicProperty(key)) return;
    const x = cx * SIZE, z = cz * SIZE;
    const fill = (a: number, y: number, b: number, A: number, Y: number, B: number, block: string) =>
        dim.fillBlocks(new BlockVolume({ x: x+a, y, z: z+b }, { x: x+A, y:Y, z:z+B }), BlockPermutation.resolve(block));
    const hash = (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0;
    const empty = (cx !== 0 || cz !== 0) && hash % 97 === 1;
    const material = empty ? "ga:diorite" : "minecraft:oak_planks";
    fill(0,64,0,15,64,15,material);
    fill(0,105,0,15,105,15,material);
    if (empty) {
        fill(0,65,0,0,104,15,material);
        fill(15,65,0,15,104,15,material);
        fill(1,65,0,14,104,0,material);
        fill(1,65,15,14,104,15,material);
        for (const edge of [0,15]) {
            fill(edge,65,6,edge,69,9,"minecraft:air");
            fill(6,65,edge,9,69,edge,"minecraft:air");
        }
        dim.setBlockType({x:x+8,y:65,z:z+8},"ga:ancient_book");
    } else {
        for (const a of [2,13]) {
            fill(a,65,2,a+1,104,5,"minecraft:bookshelf");
            fill(a,65,10,a+1,104,13,"minecraft:bookshelf");
        }
        if (hash % 3 === 0) dim.setBlockType({x:x+5,y:65,z:z+5},"minecraft:torch");
        if (hash % 173 === 2) dim.setBlockType({x:x+8,y:65,z:z+8},"ga:ancient_book");
    }
    world.setDynamicProperty(key,true);
}

async function prepare(dim: ReturnType<typeof world.getDimension>, cx: number, cz: number) {
    const area = "ga_archive_mvp";
    await world.tickingAreaManager.createTickingArea(area, {
        dimension: dim, from: {x:cx*16-16,y:64,z:cz*16-16}, to:{x:cx*16+31,y:105,z:cz*16+31}
    });
    try {
        for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++) {
            generate(dim,cx+a,cz+b);
            await system.waitTicks(1);
        }
    } finally { world.tickingAreaManager.removeTickingArea(area); }
}

system.runInterval(() => {
    if (busy) return;
    for (const player of world.getAllPlayers()) {
        if (player.dimension.id !== ID) continue;
        const cx=Math.floor(player.location.x/16), cz=Math.floor(player.location.z/16);
        let missing=false;
        for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++)
            if (!world.getDynamicProperty("ga:archive_v2_"+(cx+a)+"_"+(cz+b))) missing=true;
        if (!missing) continue;
        busy=true;
        void prepare(player.dimension,cx,cz).catch(error => console.warn("Archive generation: "+String(error))).finally(()=>{busy=false;});
        break;
    }
}, 10);

async function enter(player: Player) {
    if (player.dimension.id === ID) return;
    if (busy) {
        player.sendMessage("The Archive is loading. Try again in a moment.");
        return;
    }
    const origin = player.dimension.id;
    busy = true;
    try {
        const dim = world.getDimension(ID);
        await prepare(dim, 0, 0);
        if (!player.isValid || player.dimension.id !== origin) return;
        player.setDynamicProperty(RETURN, JSON.stringify({ dimension: player.dimension.id, ...player.location }));
        player.teleport({ x: 8.5, y: 65, z: 8.5 }, { dimension: dim });
    } catch (error) {
        if (player.isValid) player.sendMessage("Archive test failed: " + String(error));
    } finally {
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
