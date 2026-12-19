import { coalesce, index as writerIndex } from "../../packs/BP/scripts/world/terrain/volumes.js";

const CHUNK_WIDTH = 16;
const NETHER_HEIGHT = 128;
const CHUNK_SIZE = CHUNK_WIDTH * CHUNK_WIDTH * NETHER_HEIGHT;
const STILL_LAVA = 11;

const blockNames = {
  7: "minecraft:bedrock",
  11: "minecraft:lava",
  13: "minecraft:gravel",
  87: "minecraft:netherrack",
  88: "minecraft:soul_sand",
} as const;

type MaterialId = keyof typeof blockNames;
type Volume = Readonly<{
  x: number; y: number; z: number;
  x1: number; y1: number; z1: number;
  id: MaterialId;
  block: typeof blockNames[MaterialId];
}>;

export function planNetherWrites(referenceBlocks: Uint8Array) {
  if (referenceBlocks.length !== CHUNK_SIZE) throw new RangeError("Expected a full 16×128×16 Nether chunk");

  // The parity kernel stores Y contiguously. The writer groups contiguous Z.
  const reordered = new Uint8Array(CHUNK_SIZE);
  for (let x = 0; x < CHUNK_WIDTH; x++) {
    for (let z = 0; z < CHUNK_WIDTH; z++) {
      const column = (x * CHUNK_WIDTH + z) * NETHER_HEIGHT;
      for (let y = 0; y < NETHER_HEIGHT; y++) reordered[writerIndex(x, y, z)] = referenceBlocks[column + y];
    }
  }

  const solids: Volume[] = [];
  const fluids: Volume[] = [];
  for (const box of coalesce(reordered)) {
    if (!Object.hasOwn(blockNames, box.id)) throw new RangeError("Unsupported Nether block ID: " + box.id);
    const id = box.id as MaterialId;
    (id === STILL_LAVA ? fluids : solids).push({ ...box, id, block: blockNames[id] });
  }
  // Runtime must only apply fluids once solid boundaries and neighboring
  // terrain are safe to receive native fluid updates. Neither plan writes air.
  return { solids, fluids };
}
