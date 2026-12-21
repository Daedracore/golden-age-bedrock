import { BlockPermutation, BlockVolume, ListBlockVolume } from "@minecraft/server";

const names = new Map([[7, "minecraft:bedrock"], [87, "minecraft:netherrack"], [88, "minecraft:soul_sand"]]);
const maxCells = 384;
const maxSmallBoxCells = 12;

function sparseCalls(boxes) {
    const calls = [];
    const groups = new Map();
    for (const { material, from, to } of boxes) {
        const volume = (to.x - from.x + 1) * (to.y - from.y + 1) * (to.z - from.z + 1);
        if (volume > maxSmallBoxCells) {
            calls.push({ material, from, to });
            continue;
        }
        let list = groups.get(material);
        if (!list) {
            list = [];
            groups.set(material, list);
        }
        for (let x = from.x; x <= to.x; x++) for (let y = from.y; y <= to.y; y++) for (let z = from.z; z <= to.z; z++) {
            list.push({ x, y, z });
            if (list.length === maxCells) {
                calls.push({ material, list });
                list = [];
                groups.set(material, list);
            }
        }
    }
    for (const [material, list] of groups) if (list.length > 0) calls.push({ material, list });
    return calls;
}

export class SparseRigidWriter {
    constructor(dimension, plan) {
        this.plan = plan;
        this.dimension = dimension;
        this.cursor = 0;
        this.calls = undefined;
        this.permutations = new Map();
    }

    advance(limits) {
        const began = Date.now();
        if (!this.calls) this.calls = sparseCalls(this.plan.phases.rigid);
        if (this.cursor === this.calls.length) return { state: "complete", written: 0, remaining: 0 };
        if (!this.dimension.isChunkLoaded({ x: this.plan.cx * 16 + 8, y: 64, z: this.plan.cz * 16 + 8 })) {
            return { state: "unwritable", written: 0, remaining: this.calls.length - this.cursor };
        }
        let written = 0;
        do {
            const call = this.calls[this.cursor];
            let permutation = this.permutations.get(call.material);
            if (!permutation) {
                permutation = BlockPermutation.resolve(names.get(call.material));
                this.permutations.set(call.material, permutation);
            }
            const volume = call.list ? new ListBlockVolume(call.list) : new BlockVolume(call.from, call.to);
            this.dimension.fillBlocks(volume, permutation);
            this.cursor++; written++;
        } while (this.cursor < this.calls.length && written < limits.maxBoxes && Date.now() - began < limits.milliseconds);
        const remaining = this.calls.length - this.cursor;
        return { state: remaining ? "pending" : "complete", written, remaining };
    }
}
