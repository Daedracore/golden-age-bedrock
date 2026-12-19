import { system, world, type Dimension } from "@minecraft/server";

export interface ChunkPoint { readonly x: number; readonly z: number }

export function chunkAt(point: ChunkPoint): ChunkPoint {
    return { x: Math.floor(point.x / 16), z: Math.floor(point.z / 16) };
}

export function chunkRing(center: ChunkPoint, radius: number): ChunkPoint[] {
    const chunks: ChunkPoint[] = [];
    for (let r = 0; r <= radius; r++) {
        for (let x = -r; x <= r; x++) {
            for (let z = -r; z <= r; z++) {
                if (Math.max(Math.abs(x), Math.abs(z)) === r) {
                    chunks.push({ x: center.x + x, z: center.z + z });
                }
            }
        }
    }
    return chunks;
}

let leaseNumber = 0;

export async function withWritableRegion<T>(
    d: Dimension, center: ChunkPoint, radius: number, use: () => Promise<T>,
): Promise<T> {
    const manager = world.tickingAreaManager;
    const name = "goldenrock:nether_lease_" + leaseNumber++;
    const release = () => {
        if (manager.hasTickingArea(name)) manager.removeTickingArea(name);
    };
    let timeout: number | undefined;
    let expired = false;
    const pending = manager.createTickingArea(name, {
        dimension: d,
        from: { x: (center.x - radius) * 16, y: 0, z: (center.z - radius) * 16 },
        to: { x: (center.x + radius + 1) * 16 - 1, y: 127, z: (center.z + radius + 1) * 16 - 1 },
    });
    try {
        await Promise.race([
            pending.then(() => { if (expired) release(); }),
            new Promise<never>((_resolve, reject) => {
                timeout = system.runTimeout(() => {
                    expired = true;
                    reject(new Error("Bedrock did not make the portal area writable"));
                }, 300);
            }),
        ]);
        if (timeout !== undefined) { system.clearRun(timeout); timeout = undefined; }
        return await use();
    } finally {
        if (timeout !== undefined) system.clearRun(timeout);
        release();
    }
}
