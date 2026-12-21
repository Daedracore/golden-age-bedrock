import { coalesce } from "../terrain/volumes.js";
import { NETHER_BLOCK, NETHER_CHUNK_VOLUME, NETHER_CHUNK_WIDTH, NETHER_HEIGHT, netherBlockIndex } from "./nether-chunk.js";
import { type NetherChunk } from "./nether-generator.js";

export const NETHER_WRITE_PHASES = ["rigid", "gravel", "lava"] as const;
export type NetherWritePhase = typeof NETHER_WRITE_PHASES[number];
export type NetherMaterial = Exclude<typeof NETHER_BLOCK[keyof typeof NETHER_BLOCK], typeof NETHER_BLOCK.AIR>;

export interface NetherPosition { readonly x: number; readonly y: number; readonly z: number }
export interface NetherVolume {
  readonly material: NetherMaterial;
  readonly from: NetherPosition;
  readonly to: NetherPosition;
}

export interface NetherWritePlan {
  readonly cx: number;
  readonly cz: number;
  readonly phases: Readonly<Record<NetherWritePhase, readonly NetherVolume[]>>;
}

function isMaterial(id: number): id is NetherMaterial {
  return id === NETHER_BLOCK.BEDROCK || id === NETHER_BLOCK.STILL_LAVA ||
    id === NETHER_BLOCK.GRAVEL || id === NETHER_BLOCK.NETHERRACK || id === NETHER_BLOCK.SOUL_SAND;
}

type RigidMaterial = typeof NETHER_BLOCK.BEDROCK | typeof NETHER_BLOCK.NETHERRACK | typeof NETHER_BLOCK.SOUL_SAND;

function rigidVolumes(left: Uint8Array, ox: number, oz: number): NetherVolume[] {
  const boxes: NetherVolume[] = [];
  for (let x = 0; x < NETHER_CHUNK_WIDTH; x++) for (let z = 0; z < NETHER_CHUNK_WIDTH; z++) {
    const column = netherBlockIndex(x, 0, z);
    for (let y = 0; y < NETHER_HEIGHT; y++) {
      const material = left[column + y] as RigidMaterial | 0;
      if (material === 0) continue;
      let endY = y + 1, endZ = z + 1, endX = x + 1;
      while (endY < NETHER_HEIGHT && left[column + endY] === material) endY++;

      const columnMatches = (xx: number, zz: number) => {
        const start = netherBlockIndex(xx, y, zz);
        for (let yy = 0; yy < endY - y; yy++) if (left[start + yy] !== material) return false;
        return true;
      };
      while (endZ < NETHER_CHUNK_WIDTH && columnMatches(x, endZ)) endZ++;
      slices: while (endX < NETHER_CHUNK_WIDTH) {
        for (let zz = z; zz < endZ; zz++) if (!columnMatches(endX, zz)) break slices;
        endX++;
      }
      for (let xx = x; xx < endX; xx++) for (let zz = z; zz < endZ; zz++) {
        const start = netherBlockIndex(xx, y, zz);
        left.fill(0, start, start + endY - y);
      }
      boxes.push({
        material, from: { x: ox + x, y, z: oz + z },
        to: { x: ox + endX - 1, y: endY - 1, z: oz + endZ - 1 },
      });
      y = endY - 1;
    }
  }
  return boxes;
}

/** Plan exactly one fresh void chunk. Air is intentionally not written. */
export function planNetherChunk(chunk: NetherChunk): NetherWritePlan {
  const { cx, cz, blocks } = chunk;
  const ox = cx * NETHER_CHUNK_WIDTH, oz = cz * NETHER_CHUNK_WIDTH;
  if (blocks.length !== NETHER_CHUNK_VOLUME || !Number.isInteger(cx) || !Number.isInteger(cz) ||
      !Number.isSafeInteger(ox) || !Number.isSafeInteger(oz)) {
    throw new RangeError("Invalid Beta Nether chunk");
  }
  const rigid = new Uint8Array(NETHER_CHUNK_VOLUME), physical = new Uint8Array(NETHER_CHUNK_VOLUME);
  for (let x = 0; x < NETHER_CHUNK_WIDTH; x++) for (let z = 0; z < NETHER_CHUNK_WIDTH; z++) {
    const column = netherBlockIndex(x, 0, z);
    for (let y = 0; y < NETHER_HEIGHT; y++) {
      const id = blocks[column + y];
      if (id === NETHER_BLOCK.AIR) continue;
      if (!isMaterial(id)) throw new Error("Unexpected Beta Nether material " + String(id));
      if (id === NETHER_BLOCK.GRAVEL || id === NETHER_BLOCK.STILL_LAVA) {
        physical[(x * NETHER_HEIGHT + y) * NETHER_CHUNK_WIDTH + z] = id;
      } else {
        rigid[column + y] = id;
      }
    }
  }

  const phases: Record<NetherWritePhase, NetherVolume[]> = { rigid: rigidVolumes(rigid, ox, oz), gravel: [], lava: [] };
  // Keep falling gravel and flowing lava in their exact existing order.
  for (const { id, x, x1, y, y1, z, z1 } of coalesce(physical)) {
    const material = id === NETHER_BLOCK.GRAVEL ? NETHER_BLOCK.GRAVEL : NETHER_BLOCK.STILL_LAVA;
    const phase = material === NETHER_BLOCK.GRAVEL ? "gravel" : "lava";
    phases[phase].push({ material, from: { x: ox + x, y, z: oz + z }, to: { x: ox + x1, y: y1, z: oz + z1 } });
  }
  return { cx, cz, phases };
}
