import assert from "node:assert/strict";
import test from "node:test";
import { BetaNetherGenerator } from "../../packs/BP/scripts/world/beta-nether/nether-generator.js";
import { NETHER_BLOCK, netherBlockIndex } from "../../packs/BP/scripts/world/beta-nether/nether-chunk.js";
import { glowstoneSources, planOwnedGlowstone } from "./owned-glowstone.js";

const key = (x: number, z: number) => `${x},${z}`;
const cell = (x: number, y: number, z: number) => `${x},${y},${z}`;
const offsets = [[1,0,0], [-1,0,0], [0,1,0], [0,-1,0], [0,0,1], [0,0,-1]];
function square(cx: number, cz: number, radius: number) {
  const points = [];
  for (let x = cx - radius; x <= cx + radius; ++x)
    for (let z = cz - radius; z <= cz + radius; ++z) points.push({ cx:x, cz:z });
  return points;
}

test("the inverse source bound includes precisely four signed source chunks", () => {
  assert.deepEqual(glowstoneSources({ cx:-1, cz:0 }), [
    { cx:-2, cz:-1 }, { cx:-2, cz:0 }, { cx:-1, cz:-1 }, { cx:-1, cz:0 },
  ]);
  assert.throws(() => glowstoneSources({ cx:0.5, cz:0 }), /coordinates/);
});

for (const seed of [1024n, -1623774494n]) {
  test(`target-owned glowstone agrees across signed seams and request orders: ${seed}`, () => {
    const generator = new BetaNetherGenerator(seed);
    const allTerrain = square(0, 0, 3).map(({ cx, cz }) => generator.generate(cx, cz));
    const raw = new Map(allTerrain.map(c => [key(c.cx,c.cz), c.blocks]));
    const targets = square(0, 0, 2);
    const start = performance.now();
    const all = targets.map(t => planOwnedGlowstone(seed, allTerrain, t));
    const planningMs = performance.now() - start;
    const reversed = targets.toReversed().map(t => {
      const local = allTerrain.filter(c => Math.abs(c.cx - t.cx) <= 1 && Math.abs(c.cz - t.cz) <= 1);
      assert.equal(local.length, 9);
      return planOwnedGlowstone(seed, local.toReversed(), t);
    });
    assert.deepEqual(all, reversed.toReversed());
    function terrainAt(x: number, y: number, z: number) {
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
      return raw.get(key(cx,cz))?.[netherBlockIndex(x - cx*16, y, z - cz*16)];
    }

    const placements = all.flat();
    const filled = new Set<string>();
    const anchors: typeof placements = [];
    let signedSeamEdges = 0;
    for (const [i,list] of all.entries()) for (const p of list) {
      const {x,y,z} = p;
      assert.equal(Math.floor(x/16), targets[i].cx);
      assert.equal(Math.floor(z/16), targets[i].cz);
      assert.ok(!filled.has(cell(x,y,z)));
      assert.ok(y > 0 && y < 127);
      assert.equal(terrainAt(x,y,z), NETHER_BLOCK.AIR);
      if (terrainAt(x,y+1,z) === NETHER_BLOCK.NETHERRACK) anchors.push(p);
      filled.add(cell(x,y,z));
    }
    const queue = anchors.map(({x,y,z}) => [x,y,z]);
    const supported = new Set(queue.map(([x,y,z]) => cell(x,y,z)));
    for (let i=0; i<queue.length; ++i) {
      const [x,y,z] = queue[i];
      for (const [dx,dy,dz] of offsets) {
        const nx=x+dx, ny=y+dy, nz=z+dz, id=cell(nx,ny,nz);
        if (!filled.has(id)) continue;
        if ((x === -1 && nx === 0) || (z === -1 && nz === 0)) ++signedSeamEdges;
        if (!supported.has(id)) { supported.add(id); queue.push([nx,ny,nz]); }
      }
    }

    // The extra target-chunk guard keeps its cropped outer edge out of the assertion.
    for (const {x,y,z} of placements) {
      if (x >= -16 && x < 32 && z >= -16 && z < 32) assert.ok(supported.has(cell(x,y,z)));
    }
    assert.ok(anchors.length > 0);
    assert.ok(signedSeamEdges > 0, "fixture must observe a connected cluster crossing a negative/positive seam");
    assert.throws(() => planOwnedGlowstone(seed, allTerrain.filter(c => c.cx !== -1 || c.cz !== -1), {cx:0,cz:0}), /3×3/);
    console.log(`GLOWSTONE_OWNERS seed=${seed} targets=${targets.length} sourceJobs=${targets.length*4} writes=${placements.length} anchorContacts=${anchors.length} signedSeamEdges=${signedSeamEdges} planningMs=${planningMs.toFixed(1)}`);
  });
}
