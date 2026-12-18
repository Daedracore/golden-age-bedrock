import assert from "node:assert/strict";
import { test } from "node:test";
import { BetaTerrain } from "../../packs/BP/scripts/world/terrain/terrain.js";
import { BetaCaves } from "../../packs/BP/scripts/world/terrain/caves.js";
import { BetaPopulation, oreRules } from "../../packs/BP/scripts/world/terrain/population.js";
import { betaSeed } from "../../packs/BP/scripts/world/terrain/java-random.js";

test("Golden Age stone accents replace only stone, preserving all Beta ore and air", () => {
    const seed = betaSeed("gargamel");
    const terrain = new BetaTerrain(seed);
    const caves = new BetaCaves(seed);
    const withRocks = new BetaPopulation(seed, terrain);
    const without = new BetaPopulation(seed, terrain, false);
    const seen = new Set<number>();
    for (let x = -2; x <= 2; x++) {
        for (let z = -2; z <= 2; z++) {
            const base = caves.carve(x, z, terrain.surface(x, z));
            const classic = without.populate(x, z, base.slice());
            const integrated = withRocks.populate(x, z, base);
            for (let i = 0; i < integrated.length; i++) {
                const block = integrated[i];
                seen.add(block);
                if (block !== classic[i]) {
                    assert.ok(block === 134 || block === 135);
                    assert.equal(classic[i], 1);
                }
            }
        }
    }
    for (const id of [134, 135, 17, 130, ...oreRules.map(rule => rule.id)]) assert.ok(seen.has(id));
});
