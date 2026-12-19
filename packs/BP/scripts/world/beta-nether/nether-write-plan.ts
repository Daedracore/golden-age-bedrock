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

/** Plan exactly one fresh void chunk. Air is intentionally not written. */
export function planNetherChunk(chunk: NetherChunk): NetherWritePlan {
  const { cx, cz, blocks } = chunk;
  const ox = cx * NETHER_CHUNK_WIDTH, oz = cz * NETHER_CHUNK_WIDTH;
  if (blocks.length !== NETHER_CHUNK_VOLUME || !Number.isInteger(cx) || !Number.isInteger(cz) ||
      !Number.isSafeInteger(ox) || !Number.isSafeInteger(oz)) {
    throw new RangeError("Invalid Beta Nether chunk");
  }
  const writerOrder = new Uint8Array(NETHER_CHUNK_VOLUME);
  for (let x = 0; x < NETHER_CHUNK_WIDTH; x++) for (let y = 0; y < NETHER_HEIGHT; y++) {
    for (let z = 0; z < NETHER_CHUNK_WIDTH; z++) {
      const contiguousZ = (x * NETHER_HEIGHT + y) * NETHER_CHUNK_WIDTH + z;
      writerOrder[contiguousZ] = blocks[netherBlockIndex(x, y, z)];
    }
  }

  const phases: Record<NetherWritePhase, NetherVolume[]> = { rigid: [], gravel: [], lava: [] };
  for (const box of coalesce(writerOrder)) {
    const id: unknown = box.id;
    if (typeof id !== "number" || !isMaterial(id)) throw new Error("Unexpected Beta Nether material " + String(id));
    const { x, x1, y, y1, z, z1 } = box;
    const phase = id === NETHER_BLOCK.STILL_LAVA ? "lava" : id === NETHER_BLOCK.GRAVEL ? "gravel" : "rigid";
    phases[phase].push({ material: id, from: { x: ox + x, y, z: oz + z }, to: { x: ox + x1, y: y1, z: oz + z1 } });
  }
  return { cx, cz, phases };
}
