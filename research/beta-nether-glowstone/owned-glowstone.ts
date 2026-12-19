import type { NetherChunk } from "../../packs/BP/scripts/world/beta-nether/nether-generator.js";
import { NETHER_CHUNK_WIDTH as WIDTH } from "../../packs/BP/scripts/world/beta-nether/nether-chunk.js";
import { planNetherGlowstone, type GlowstonePlacement } from "./glowstone.js";

export interface GlowstoneChunkPosition {
  readonly cx: number;
  readonly cz: number;
}

function key(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function validate({ cx, cz }: GlowstoneChunkPosition): void {
  for (const c of [cx, cz]) {
    if (!Number.isSafeInteger(c) || !Number.isSafeInteger((c - 1) * WIDTH) ||
        !Number.isSafeInteger((c + 2) * WIDTH)) {
      throw new RangeError("Invalid glowstone target coordinates");
    }
  }
}

/**
 * Anchors lie at local x/z 8..23, and growth adds -7..7 independently.
 * Thus every source writes strictly within local x/z 1..30: its own,
 * east, south and southeast chunks. Invert those offsets for the target.
 */
export function glowstoneSources(target: GlowstoneChunkPosition): GlowstoneChunkPosition[] {
  validate(target);
  const sources: GlowstoneChunkPosition[] = [];
  for (const dx of [-1, 0]) for (const dz of [-1, 0]) {
    sources.push({ cx: target.cx + dx, cz: target.cz + dz });
  }
  return sources;
}

/**
 * One chunk owns every write. Each source grows against fresh raw terrain
 * plus its own overlay, never against outputs from another source or a save.
 * The union preserves every source's path back to its original anchor;
 * merged clusters can touch, so single-neighbor counts apply per source.
 */
export function planOwnedGlowstone(
  seed: bigint,
  terrain: readonly NetherChunk[],
  target: GlowstoneChunkPosition,
): readonly GlowstonePlacement[] {
  const sources = glowstoneSources(target);
  const raw = new Map<string, NetherChunk>();
  for (const chunk of terrain) {
    if (Math.abs(chunk.cx - target.cx) > 1 || Math.abs(chunk.cz - target.cz) > 1) continue;
    const identity = key(chunk.cx, chunk.cz);
    if (raw.has(identity)) throw new Error("Duplicate glowstone terrain chunk");
    raw.set(identity, chunk);
  }

  const seen = new Set<string>();
  const writes: GlowstonePlacement[] = [];
  for (const source of sources) {
    const halo: NetherChunk[] = [];
    for (const dx of [0, 1]) for (const dz of [0, 1]) {
      const chunk = raw.get(key(source.cx + dx, source.cz + dz));
      if (!chunk) throw new Error("Owned glowstone requires a complete 3×3 raw terrain neighborhood");
      halo.push(chunk);
    }
    for (const placement of planNetherGlowstone(seed, halo, [source])) {
      const { x, y, z } = placement;
      if (Math.floor(x / WIDTH) !== target.cx || Math.floor(z / WIDTH) !== target.cz) continue;
      const id = `${x},${y},${z}`;
      if (seen.has(id)) continue;
      seen.add(id);
      writes.push(placement);
    }
  }
  return writes;
}
