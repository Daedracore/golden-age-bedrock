import { BlockPermutation, type Dimension } from "@minecraft/server";
import { NETHER_BLOCK } from "./nether-chunk.js";

type Cell = Readonly<{ x: number; y: number; z: number }>;
type CachedMaterial = (x: number, y: number, z: number) => number | undefined;
type FlowCell = Cell & { depth: number };
const OUTLETS = [[0, -1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1]] as const;

const AIR = "minecraft:air";
const FLOW = "minecraft:flowing_lava";
const NATURAL_FLOORS: ReadonlyMap<number, string> = new Map([
    [NETHER_BLOCK.NETHERRACK, "minecraft:netherrack"], [NETHER_BLOCK.SOUL_SAND, "minecraft:soul_sand"],
    [NETHER_BLOCK.GRAVEL, "minecraft:gravel"], [NETHER_BLOCK.BEDROCK, "minecraft:bedrock"],
    [NETHER_BLOCK.STILL_LAVA, "minecraft:lava"],
]);

export function arrivalFall(
    source: Cell, cached: CachedMaterial, read: (position: Cell) => string | undefined,
    writable: (position: Cell) => boolean,
): FlowCell[] {
    const opens = OUTLETS.map(([x, y, z]) => ({ x: source.x + x, y: source.y + y, z: source.z + z }))
        .filter((p) => cached(p.x, p.y, p.z) === NETHER_BLOCK.AIR && read(p) === AIR);
    if (opens.length !== 1) return [];
    const [outlet] = opens;
    const lateral = outlet.y === source.y;
    const flow: FlowCell[] = [];
    // Depth zero is reserved for the natural spring; Bedrock removes falling segments when supply stops.
    for (let y = outlet.y; y > 0; y--) {
        const p = { ...outlet, y };
        const raw = cached(p.x, p.y, p.z);
        if (raw !== NETHER_BLOCK.AIR) {
            if (raw === undefined) return [];
            const floor = NATURAL_FLOORS.get(raw);
            const actual = read(p);
            const connected = floor !== undefined && (actual === floor || (raw === NETHER_BLOCK.STILL_LAVA && actual === FLOW));
            return connected && flow.length >= 3 ? flow : [];
        }
        if (!writable(p) || read(p) !== AIR) return [];
        flow.push({ ...p, depth: lateral ? y === outlet.y ? 2 : 10 : 8 });
    }
    return [];
}

export function placeArrivalFall(d: Dimension, flow: readonly FlowCell[]) {
    const placed: FlowCell[] = [];
    try {
        for (let i = flow.length - 1; i >= 0; i--) {
            const p = flow[i];
            const block = d.getBlock(p);
            if (block?.typeId !== AIR) throw new Error("Nether fall changed before placement");
            block.setPermutation(BlockPermutation.resolve(FLOW, { liquid_depth: p.depth }));
            placed.push(p);
        }
    } catch (error: unknown) {
        for (const p of placed) {
            try {
                const block = d.getBlock(p);
                if (block?.typeId === FLOW && block.permutation.matches(FLOW, { liquid_depth: p.depth })) block.setType(AIR);
            } catch { /* An unloaded native block will settle from its real source next time. */ }
        }
        console.warn("Goldenrock Beta Nether arrival flow: " + String(error));
    }
}
