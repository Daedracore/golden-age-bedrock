import assert from "node:assert/strict";
import { test } from "node:test";
import { BetaTerrain } from "../../packs/BP/scripts/world/terrain/terrain.js";
import { BetaCaves } from "../../packs/BP/scripts/world/terrain/caves.js";
import { BetaPopulation, oreRules } from "../../packs/BP/scripts/world/terrain/population.js";
import { betaSeed } from "../../packs/BP/scripts/world/terrain/java-random.js";
import { defaultBetaSeed, startMode } from "../../packs/BP/scripts/world/terrain/start-policy.js";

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

test("new worlds start automatically; established worlds keep manual entry", () => {
    assert.equal(startMode(undefined, 0), "fresh");
    assert.equal(startMode(undefined, 24_000), "manual");
    assert.equal(startMode(undefined, Number.NaN), "manual");
    assert.equal(startMode("fresh", 48_000), "fresh");
    assert.equal(startMode("manual", 0), "manual");
});

test("keeps Bedrock's precise signed 64-bit seed and falls back to random", () => {
    assert.equal(defaultBetaSeed("-9223372036854775808"), "-9223372036854775808");
    assert.equal(defaultBetaSeed("9223372036854775807"), "9223372036854775807");
    assert.equal(defaultBetaSeed(undefined, () => 0.5), "-9223372034707292160");
    assert.notEqual(defaultBetaSeed(undefined, () => 0.5), defaultBetaSeed(undefined, () => 0.25));
});

test("cached terrain, caves and population match fresh calculations across seeds and travel order", () => {
    for (const value of ["gargamel", "918247736932172523", "-1221973469114418261"]) {
        const seed = betaSeed(value);
        const make = (cache: boolean) => {
            const terrain = new BetaTerrain(seed, cache);
            const caves = new BetaCaves(seed, cache);
            const population = new BetaPopulation(seed, terrain);
            return (x: number, z: number) => {
                const surface = terrain.surface(x, z);
                const carved = caves.carve(x, z, surface.slice());
                return [surface, carved.slice(), population.populate(x, z, carved)];
            };
        };
        const baseline = make(false);
        const optimized = make(true);
        const coords = [...Array.from({length:20}, (_, i) => [i % 5 - 2, Math.floor(i / 5) - 2]), [80, -82], [-73, 90]];
        const expected = coords.map(([x, z]) => baseline(x, z));
        for (let i=coords.length-1;i>=0;i--) {
            const [x,z]=coords[i];
            assert.deepEqual(optimized(x,z),expected[i],value + " chunk " + x + "," + z);
        }
    }
});
