/** Pure Java Beta Nether chunk layout and material palette. */
export const NETHER_CHUNK_WIDTH = 16;
export const NETHER_HEIGHT = 128;
export const NETHER_CHUNK_VOLUME = NETHER_CHUNK_WIDTH * NETHER_CHUNK_WIDTH * NETHER_HEIGHT;

export const NETHER_BLOCK = {
  AIR: 0, BEDROCK: 7, STILL_LAVA: 11, GRAVEL: 13, NETHERRACK: 87, SOUL_SAND: 88,
} as const;

export function netherBlockIndex(x: number, y: number, z: number): number {
  return (x * NETHER_CHUNK_WIDTH + z) * NETHER_HEIGHT + y;
}
