import { BlockPermutation, BlockVolume, type Dimension } from "@minecraft/server";
import { NETHER_BLOCK, NETHER_CHUNK_WIDTH } from "./nether-chunk.js";
import { type NetherMaterial } from "./nether-write-plan.js";
import { type NetherVolumeSink } from "./nether-writer.js";

const BLOCK_NAMES: Readonly<Record<NetherMaterial, string>> = {
  [NETHER_BLOCK.BEDROCK]: "minecraft:bedrock",
  [NETHER_BLOCK.STILL_LAVA]: "minecraft:lava",
  [NETHER_BLOCK.GRAVEL]: "minecraft:gravel",
  [NETHER_BLOCK.NETHERRACK]: "minecraft:netherrack",
  [NETHER_BLOCK.SOUL_SAND]: "minecraft:soul_sand",
};

/** Bridge only: no subscriptions, tickets, writes on construction, or save keys. */
export function createBedrockNetherSink(dimension: Dimension): NetherVolumeSink {
  const permutations = new Map<NetherMaterial, BlockPermutation>();
  return {
    isWritable(cx, cz) {
      const middle = NETHER_CHUNK_WIDTH / 2;
      return dimension.isChunkLoaded({ x: cx * NETHER_CHUNK_WIDTH + middle, y: 64, z: cz * NETHER_CHUNK_WIDTH + middle });
    },
    fill({ material, from, to }) {
      let permutation = permutations.get(material);
      if (!permutation) {
        permutation = BlockPermutation.resolve(BLOCK_NAMES[material]);
        permutations.set(material, permutation);
      }
      dimension.fillBlocks(new BlockVolume(from, to), permutation);
    },
  };
}
