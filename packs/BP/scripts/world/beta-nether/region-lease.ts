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

const PORTAL_LEASE_TICKS = 300;
const LIVE_LEASE_TICKS = 32;
const FIRST_VIEW_LEASE_TICKS = 72;

let leaseNumber = 0;

type LeaseReady = { ready: true } | { ready: false } | { ready: false; error: unknown };
type LeaseResult<T> = { ready: true; value: T } | { ready: false };

async function tryWithWritableRegion<T>(
    d: Dimension, center: ChunkPoint, radius: number, ticks: number, use: () => Promise<T>,
): Promise<LeaseResult<T>> {
    const manager = world.tickingAreaManager;
    const name = "goldenrock:nether_lease_" + leaseNumber++;
    const release = () => {
        if (manager.hasTickingArea(name)) manager.removeTickingArea(name);
    };
    let timeout: number | undefined;
    let expired = false;
    try {
        const ready = await new Promise<LeaseReady>((resolve) => {
            const pending = manager.createTickingArea(name, {
                dimension: d,
                from: { x: (center.x - radius) * 16, y: 0, z: (center.z - radius) * 16 },
                to: { x: (center.x + radius + 1) * 16 - 1, y: 127, z: (center.z + radius + 1) * 16 - 1 },
            });
            timeout = system.runTimeout(() => {
                expired = true;
                resolve({ ready: false });
            }, ticks);
            // Resolve, rather than rejecting a losing Promise.race branch on timeout.
            void pending.then(() => {
                if (!expired) {
                    resolve({ ready: true });
                    return;
                }
                try { release(); } catch (error: unknown) {
                    console.warn("Goldenrock Nether expired region release: " + String(error));
                }
            }, (error: unknown) => resolve({ ready: false, error }));
        });
        if (timeout !== undefined) { system.clearRun(timeout); timeout = undefined; }
        if ("error" in ready) throw ready.error;
        if (!ready.ready) return { ready: false };
        return { ready: true, value: await use() };
    } finally {
        if (timeout !== undefined) system.clearRun(timeout);
        release();
    }
}

export async function withWritableRegion<T>(
    d: Dimension, center: ChunkPoint, radius: number, use: () => Promise<T>,
): Promise<T> {
    const result = await tryWithWritableRegion(d, center, radius, PORTAL_LEASE_TICKS, use);
    if (!result.ready) throw new Error("Bedrock did not make the portal area writable");
    return result.value;
}

/** Background work must release its turn quickly if the engine cannot load a cold chunk. */
export async function withLiveNetherChunk(d: Dimension, center: ChunkPoint, use: () => Promise<void>) {
    const result = await tryWithWritableRegion(d, center, 0, LIVE_LEASE_TICKS, use);
    return result.ready;
}

export async function withNetherFirstView(d: Dimension, center: ChunkPoint, use: () => Promise<void>) {
    const result = await tryWithWritableRegion(d, center, 2, FIRST_VIEW_LEASE_TICKS, use);
    return result.ready;
}
