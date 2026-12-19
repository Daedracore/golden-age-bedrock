import { NetherCaves } from "./nether-caves.js";
import { NetherDensity } from "./nether-density.js";
import { NETHER_CHUNK_WIDTH } from "./nether-chunk.js";

export interface NetherChunk {
  readonly cx: number;
  readonly cz: number;
  /** Java layout: local Y is contiguous. Each generation owns its buffer. */
  readonly blocks: Uint8Array;
}

/** One reusable kernel per world seed. This module does not touch Bedrock state. */
export class BetaNetherGenerator {
  private readonly density: NetherDensity;
  private readonly caves: NetherCaves;

  constructor(seed: bigint) {
    this.density = new NetherDensity(seed);
    this.caves = new NetherCaves(seed);
  }

  generate(cx: number, cz: number): NetherChunk {
    const work = this.generateSteps(cx, cz);
    for (let step = work.next(); ; step = work.next()) if (step.done) return step.value;
  }

  /** A scheduler can yield between the density/surface passes and cave-origin groups. */
  *generateSteps(cx: number, cz: number): Generator<void, NetherChunk> {
    if (!Number.isSafeInteger(cx) || !Number.isSafeInteger(cz) ||
        !Number.isSafeInteger(cx * NETHER_CHUNK_WIDTH) || !Number.isSafeInteger(cz * NETHER_CHUNK_WIDTH)) {
      throw new RangeError("Invalid Beta Nether chunk coordinates");
    }
    const blocks = this.density.base(cx, cz);
    yield;
    this.density.surface(cx, cz, blocks);
    yield;
    yield* this.caves.carveSteps(cx, cz, blocks);
    return { cx, cz, blocks };
  }
}
