import assert from "node:assert/strict";
import test from "node:test";
import { BetaNetherGenerator } from "../../packs/BP/scripts/world/beta-nether/nether-generator.js";
import { NETHER_BLOCK, NETHER_CHUNK_VOLUME, netherBlockIndex } from "../../packs/BP/scripts/world/beta-nether/nether-chunk.js";
import { planNetherGlowstone } from "./glowstone.js";

function square(minX: number, minZ: number, width: number) {
  return Array.from({ length: width * width }, (_, i) => ({
    cx: minX + Math.floor(i / width), cz: minZ + i % width,
  }));
}

const neighbors = [
  [-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1],
];
const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

for (const [seed, center] of [[1024n, 4], [-1623774494n, -5]] as const) {
  test(`fresh, reproducible supported growth under signed native terrain: ${seed}`, () => {
    const generator = new BetaNetherGenerator(seed);
    const neighborhood = square(center - 2, -2, 6);
    const origins = square(center - 2, -2, 5);
    const terrain = neighborhood.map(({cx, cz}) => generator.generate(cx, cz));
    const placements = planNetherGlowstone(seed, terrain, origins);
    const reordered = neighborhood.toReversed().map(({cx, cz}) => generator.generate(cx, cz));
    assert.deepEqual(planNetherGlowstone(seed, reordered, origins.toReversed()), placements);
    assert.deepEqual(terrain.map(c => c.blocks), reordered.toReversed().map(c => c.blocks));

    function terrainAt(x: number, y: number, z: number) {
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
      return terrain.find(c => c.cx === cx && c.cz === cz)?.blocks[netherBlockIndex(x - cx * 16, y, z - cz * 16)];
    }

    const seen = new Set<string>();
    let anchors = 0, growth = 0, boundaries = 0;
    for (const {x, y, z, kind} of placements) {
      const cell = key(x, y, z);
      assert.ok(!seen.has(cell));
      assert.ok(y > 0 && y < 127);
      assert.equal(terrainAt(x, y, z), NETHER_BLOCK.AIR);
      if (kind === "anchor") {
        assert.equal(terrainAt(x, y + 1, z), NETHER_BLOCK.NETHERRACK);
        ++anchors;
      } else {
        assert.equal(neighbors.filter(([dx, dy, dz]) => seen.has(key(x + dx, y + dy, z + dz))).length, 1);
        ++growth;
      }
      if ([0, 15].includes(x & 15) || [0, 15].includes(z & 15)) ++boundaries;
      seen.add(cell);
    }
    assert.ok(anchors > 0 && growth > 0 && boundaries > 0);
    console.log(`GLOWSTONE_TS seed=${seed} blocks=${placements.length} anchors=${anchors} growth=${growth} boundaryBlocks=${boundaries}`);
  });
}

test("empty, full, and capped terrains do not acquire unattached decoration", () => {
  for (const material of [NETHER_BLOCK.AIR, NETHER_BLOCK.BEDROCK, NETHER_BLOCK.NETHERRACK]) {
    const terrain = square(-1, -1, 2).map(position => ({
      ...position, blocks: new Uint8Array(NETHER_CHUNK_VOLUME).fill(material),
    }));
    assert.deepEqual(planNetherGlowstone(42n, terrain, [terrain[0]]), []);
  }
});

test("rejects a missing guard chunk and duplicate terrain or origins", () => {
  const terrain = square(0, 0, 2).map(position => ({
    ...position, blocks: new Uint8Array(NETHER_CHUNK_VOLUME),
  }));
  assert.throws(() => planNetherGlowstone(42n, terrain.slice(0, 3), [terrain[0]]), /halo/);
  assert.throws(() => planNetherGlowstone(42n, [...terrain, terrain[0]], [terrain[0]]), /duplicate/);
  assert.throws(() => planNetherGlowstone(42n, terrain, [terrain[0], terrain[0]]), /Duplicate/);
});
