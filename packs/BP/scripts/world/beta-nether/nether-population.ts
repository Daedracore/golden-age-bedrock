import { JavaRandom } from "../terrain/java-random.js";
import { NETHER_BLOCK as BLOCK, NETHER_HEIGHT as HEIGHT, netherBlockIndex } from "./nether-chunk.js";
import type { NetherChunk } from "./nether-generator.js";

export interface PopulationChunk { readonly x: number; readonly z: number }
interface Point { readonly x: number; readonly y: number; readonly z: number }
export type NetherFeature = Readonly<Point & {
    kind: "glowstone" | "spring" | "fire" | "brown_mushroom" | "red_mushroom";
    replaces: "air" | "netherrack";
}>;

export const netherPopulationPriority = { spring: 0, glowstone: 1, fire: 2, brown_mushroom: 3, red_mushroom: 3 } as const;

const OFFSETS = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, 1, 0]] as const;
type ReadTerrain = (x: number, y: number, z: number) => number | undefined;

export function springMaterial(read: ReadTerrain, x: number, y: number, z: number): NetherFeature["replaces"] | undefined {
    if (read(x, y + 1, z) !== BLOCK.NETHERRACK) return undefined;
    const center = read(x, y, z);
    if (center !== BLOCK.AIR && center !== BLOCK.NETHERRACK) return undefined;
    let rock = 0, air = 0;
    for (let i = 0; i < 5; i++) {
        const [dx, dy, dz] = OFFSETS[i];
        const id = read(x + dx, y + dy, z + dz);
        if (id === BLOCK.NETHERRACK) rock++;
        if (id === BLOCK.AIR) air++;
    }
    return rock === 4 && air === 1 ? center === BLOCK.AIR ? "air" : "netherrack" : undefined;
}

const sourceSeed = (seed: bigint, cx: number, cz: number) =>
    seed ^ (BigInt(cx) * 341873128712n + BigInt(cz) * 132897987541n);

export function planNetherSprings(seed: bigint, owner: PopulationChunk, readRaw: ReadTerrain): NetherFeature[] {
    const springs = new Map<number, NetherFeature>();
    const ox = owner.x * 16, oz = owner.z * 16;
    for (let dx = -1; dx <= 0; dx++) for (let dz = -1; dz <= 0; dz++) {
        const cx = owner.x + dx, cz = owner.z + dz;
        const random = new JavaRandom(sourceSeed(seed, cx, cz) ^ 722911n);
        for (let attempt = 0; attempt < 9; attempt++) {
            const x = cx * 16 + 8 + random.nextInt(16);
            const y = 4 + random.nextInt(120);
            const z = cz * 16 + 8 + random.nextInt(16);
            if (x < ox || x >= ox + 16 || z < oz || z >= oz + 16) continue;
            const replaces = springMaterial(readRaw, x, y, z);
            if (replaces) springs.set(netherBlockIndex(x - ox, y, z - oz), { x, y, z, kind: "spring", replaces });
        }
    }
    return [...springs.values()];
}

export function populationHalo(owner: PopulationChunk): PopulationChunk[] {
    const chunks: PopulationChunk[] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        chunks.push({ x: owner.x + dx, z: owner.z + dz });
    }
    return chunks;
}

/** Four deterministic source chunks paint only their writes owned by this chunk. */
export function* planNetherPopulation(
    seed: bigint, owner: PopulationChunk, terrain: ReadonlyArray<NetherChunk>,
): Generator<void, readonly NetherFeature[]> {
    const halo = new Map<string, NetherChunk>(terrain.map((chunk) => [chunk.cx + "," + chunk.cz, chunk]));
    function readRaw(x: number, y: number, z: number) {
        if (y < 0 || y >= HEIGHT) return undefined;
        const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
        return halo.get(cx + "," + cz)?.blocks[netherBlockIndex(x - cx * 16, y, z - cz * 16)];
    }
    const owned = new Map<number, NetherFeature>();
    const ownerX = owner.x * 16, ownerZ = owner.z * 16;
    function addOwned(x: number, y: number, z: number, kind: NetherFeature["kind"], replaces: NetherFeature["replaces"]) {
        if (x < ownerX || x >= ownerX + 16 || z < ownerZ || z >= ownerZ + 16) return;
        const key = netherBlockIndex(x - ownerX, y, z - ownerZ);
        const previous = owned.get(key);
        if (!previous || netherPopulationPriority[kind] < netherPopulationPriority[previous.kind]) {
            owned.set(key, { x, y, z, kind, replaces });
        }
    }
    for (const p of planNetherSprings(seed, owner, readRaw)) addOwned(p.x, p.y, p.z, p.kind, p.replaces);
    for (let dx = -1; dx <= 0; dx++) for (let dz = -1; dz <= 0; dz++) {
        const cx = owner.x + dx, cz = owner.z + dz;
        const baseX = cx * 16, baseZ = cz * 16;
        const mixed = sourceSeed(seed, cx, cz);
        const glowing = new Set<number>();
        const lightKey = (x: number, y: number, z: number) => ((x - baseX) * 32 + z - baseZ) * HEIGHT + y;
        const addLight = (x: number, y: number, z: number) => {
            glowing.add(lightKey(x, y, z));
            addOwned(x, y, z, "glowstone", "air");
        };
        const random = new JavaRandom(mixed);
        const sparseAttempts = 1 + random.nextInt(random.nextInt(10) + 1);
        for (const [attempts, range, bottom] of [[sparseAttempts, 120, 4], [11, 128, 0]]) {
            for (let attempt = 0; attempt < attempts; attempt++) {
                const x = baseX + 8 + random.nextInt(16);
                const y = bottom + random.nextInt(range);
                const z = baseZ + 8 + random.nextInt(16);
                const anchor = lightKey(x, y, z);
                if (y <= 0 || y >= HEIGHT - 1 || glowing.has(anchor) ||
                    readRaw(x, y, z) !== BLOCK.AIR || readRaw(x, y + 1, z) !== BLOCK.NETHERRACK) continue;
                addLight(x, y, z);
                for (let roll = 0; roll < 1501; roll++) {
                    if (roll % 64 === 0) yield;
                    const px = x + random.nextInt(8) - random.nextInt(8);
                    const py = y - random.nextInt(12);
                    const pz = z + random.nextInt(8) - random.nextInt(8);
                    if (py <= 0 || glowing.has(lightKey(px, py, pz)) || readRaw(px, py, pz) !== BLOCK.AIR) continue;
                    let count = 0;
                    for (const [sx, sy, sz] of OFFSETS) {
                        if (glowing.has(lightKey(px + sx, py + sy, pz + sz)) && ++count > 1) break;
                    }
                    if (count === 1) addLight(px, py, pz);
                }
            }
        }
        const fireRandom = new JavaRandom(mixed ^ 621512n);
        const patches = 1 + fireRandom.nextInt(fireRandom.nextInt(10) + 1);
        for (let patch = 0; patch < patches; patch++) {
            const x = baseX + 8 + fireRandom.nextInt(16);
            const y = 4 + fireRandom.nextInt(120);
            const z = baseZ + 8 + fireRandom.nextInt(16);
            for (let roll = 0; roll < 64; roll++) {
                const px = x + fireRandom.nextInt(8) - fireRandom.nextInt(8);
                const py = y + fireRandom.nextInt(4) - fireRandom.nextInt(4);
                const pz = z + fireRandom.nextInt(8) - fireRandom.nextInt(8);
                if (py > 0 && py < HEIGHT - 1 && readRaw(px, py, pz) === BLOCK.AIR &&
                    readRaw(px, py - 1, pz) === BLOCK.NETHERRACK) addOwned(px, py, pz, "fire", "air");
            }
        }
        // Beta samples one origin per colour and scatters 64 points near each.
        const fungi = new JavaRandom(mixed ^ 17123n);
        for (const kind of ["brown_mushroom", "red_mushroom"] as const) {
            const x = baseX + 8 + fungi.nextInt(16);
            const y = fungi.nextInt(HEIGHT);
            const z = baseZ + 8 + fungi.nextInt(16);
            for (let roll = 0; roll < 64; roll++) {
                const px = x + fungi.nextInt(8) - fungi.nextInt(8);
                const py = y + fungi.nextInt(4) - fungi.nextInt(4);
                const pz = z + fungi.nextInt(8) - fungi.nextInt(8);
                if (py <= 0 || py >= HEIGHT - 1 || readRaw(px, py, pz) !== BLOCK.AIR) continue;
                const floor = readRaw(px, py - 1, pz);
                if (floor === BLOCK.NETHERRACK || floor === BLOCK.SOUL_SAND || floor === BLOCK.GRAVEL) {
                    addOwned(px, py, pz, kind, "air");
                }
            }
        }
        yield;
    }
    return [...owned.values()];
}
