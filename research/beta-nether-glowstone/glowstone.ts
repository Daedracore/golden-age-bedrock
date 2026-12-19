import { JavaRandom } from "../../packs/BP/scripts/world/terrain/java-random.js";
import {
  NETHER_BLOCK, NETHER_CHUNK_VOLUME, NETHER_CHUNK_WIDTH as WIDTH,
  NETHER_HEIGHT as HEIGHT, netherBlockIndex,
} from "../../packs/BP/scripts/world/beta-nether/nether-chunk.js";
import type { NetherChunk } from "../../packs/BP/scripts/world/beta-nether/nether-generator.js";

interface ChunkPosition { readonly cx: number; readonly cz: number }
interface BlockPosition { readonly x: number; readonly y: number; readonly z: number }
export interface GlowstonePlacement extends BlockPosition {
  readonly kind: "anchor" | "growth";
}

const GLOWSTONE = 89;
const NEIGHBORS = [
  [-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1],
] as const;
const chunkKey = (x: number, z: number) => `${x},${z}`;
const blockKey = (x: number, y: number, z: number) => `${x},${y},${z}`;

function validatePosition({ cx, cz }: ChunkPosition): void {
  if (![cx, cz].every((c) => Number.isSafeInteger(c) && Number.isSafeInteger(c * WIDTH + 2 * WIDTH))) {
    throw new RangeError("Invalid glowstone chunk coordinates");
  }
}

/**
 * Plan one canonical batch, using only fresh pre-decoration terrain.
 * The same seed and origin set give the same writes regardless of input order.
 * A different origin set is a different schedule, not an incremental replay.
 */
export function planNetherGlowstone(
  seed: bigint,
  terrain: readonly NetherChunk[],
  origins: readonly ChunkPosition[],
): readonly GlowstonePlacement[] {
  const chunks = new Map<string, Uint8Array>();
  for (const chunk of terrain) {
    validatePosition(chunk);
    const key = chunkKey(chunk.cx, chunk.cz);
    if (chunk.blocks.length !== NETHER_CHUNK_VOLUME || chunks.has(key)) {
      throw new Error("Invalid or duplicate glowstone terrain chunk");
    }
    chunks.set(key, chunk.blocks);
  }
  const ordered = [...origins].sort((a, b) => a.cx - b.cx || a.cz - b.cz);
  const uniqueOrigins = new Set<string>();
  for (const origin of ordered) {
    validatePosition(origin);
    const key = chunkKey(origin.cx, origin.cz);
    if (uniqueOrigins.has(key)) throw new Error("Duplicate glowstone origin");
    uniqueOrigins.add(key);
    for (const east of [0, 1]) for (const south of [0, 1]) {
      if (!chunks.has(chunkKey(origin.cx + east, origin.cz + south))) {
        throw new Error("Glowstone origin requires its east/south 2×2 terrain halo");
      }
    }
  }

  const occupied = new Set<string>();
  const placements: GlowstonePlacement[] = [];
  function read(x: number, y: number, z: number): number | undefined {
    if (y < 0 || y >= HEIGHT) return undefined;
    const cx = Math.floor(x / WIDTH), cz = Math.floor(z / WIDTH);
    return occupied.has(blockKey(x, y, z)) ? GLOWSTONE :
      chunks.get(chunkKey(cx, cz))?.[netherBlockIndex(x - cx * WIDTH, y, z - cz * WIDTH)];
  }
  function add(x: number, y: number, z: number, kind: GlowstonePlacement["kind"]): void {
    occupied.add(blockKey(x, y, z));
    placements.push({ x, y, z, kind });
  }
  function grow(rng: JavaRandom, x: number, y: number, z: number): void {
    if (y <= 0 || y >= HEIGHT - 1 || read(x, y, z) !== NETHER_BLOCK.AIR ||
        read(x, y + 1, z) !== NETHER_BLOCK.NETHERRACK) return;
    add(x, y, z, "anchor");
    for (let roll = 0; roll < 1501; ++roll) {
      const px = x + rng.nextInt(8) - rng.nextInt(8);
      const py = y - rng.nextInt(12);
      const pz = z + rng.nextInt(8) - rng.nextInt(8);
      if (py <= 0 || read(px, py, pz) !== NETHER_BLOCK.AIR) continue;
      let touching = 0;
      for (const [dx, dy, dz] of NEIGHBORS) {
        if (read(px + dx, py + dy, pz + dz) === GLOWSTONE && ++touching > 1) break;
      }
      if (touching === 1) add(px, py, pz, "growth");
    }
  }

  for (const { cx, cz } of ordered) {
    // Independent local random stream; the Java provider reused a shared stream.
    const rng = new JavaRandom(seed ^ (BigInt(cx) * 341873128712n + BigInt(cz) * 132897987541n));
    const lowAttempts = 1 + rng.nextInt(rng.nextInt(10) + 1);
    for (const [attempts, range, bottom] of [[lowAttempts, 120, 4], [11, 128, 0]]) {
      for (let attempt = 0; attempt < attempts; ++attempt) {
        const x = cx * WIDTH + 8 + rng.nextInt(WIDTH);
        const y = bottom + rng.nextInt(range);
        const z = cz * WIDTH + 8 + rng.nextInt(WIDTH);
        grow(rng, x, y, z);
      }
    }
  }
  return placements;
}
