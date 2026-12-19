import assert from "node:assert/strict";
import { test } from "node:test";
import { BetaCaves } from "../../packs/BP/scripts/world/terrain/caves.js";
import { BetaPopulation } from "../../packs/BP/scripts/world/terrain/population.js";
import { SURFACE_Y } from "../../packs/BP/scripts/world/terrain/stream-policy.js";
import { BetaTerrain } from "../../packs/BP/scripts/world/terrain/terrain.js";

test("stone veins only replace ordinary stone and agree across writers and bands", () => {
  for (const seed of [-1623774494n, 1024n, -774131146n]) {
    const terrain = new BetaTerrain(seed, true, true);
    const caves = new BetaCaves(seed, true);
    const baseline = new BetaPopulation(seed, terrain, false, true);
    const fast = new BetaPopulation(seed, terrain, true, true);
    const slow = new BetaPopulation(seed, terrain, true, false);
    let granite = 0;
    let diorite = 0;

    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) {
      const carved = caves.carve(x, z, terrain.surface(x, z));
      const plain = baseline.populate(x, z, carved.slice());
      const expanded = fast.populate(x, z, carved.slice());
      assert.deepEqual(expanded, slow.populate(x, z, carved.slice()));
      const staged = carved.slice();
      for (const _ of fast.steps(x, z, staged, SURFACE_Y, 128)) { /* finish surface */ }
      for (const _ of fast.steps(x, z, staged, 0, SURFACE_Y)) { /* finish underground */ }
      assert.deepEqual(staged, expanded);

      for (let i = 0; i < expanded.length; i++) {
        if (expanded[i] === plain[i]) continue;
        assert.equal(plain[i], 1);
        assert.ok(expanded[i] === 134 || expanded[i] === 135);
        if (expanded[i] === 134) granite++;
        else diorite++;
      }
    }
    assert.ok(granite > 0 && diorite > 0);
  }
});
