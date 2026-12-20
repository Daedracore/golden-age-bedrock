import assert from "node:assert/strict";
import { test } from "node:test";
import { NETHER_BLOCK as block } from "../../packs/BP/scripts/world/beta-nether/nether-chunk.js";
import { BetaNetherGenerator } from "../../packs/BP/scripts/world/beta-nether/nether-generator.js";
import { planNetherPopulation, populationHalo, springMaterial } from "../../packs/BP/scripts/world/beta-nether/nether-population.js";

test("lava spring accepts one dry exit in a netherrack wall or ceiling", () => {
    const points = new Map<string, number>([
        ["0,71,0", block.NETHERRACK], ["0,70,0", block.AIR],
        ["-1,70,0", block.NETHERRACK], ["1,70,0", block.NETHERRACK],
        ["0,70,-1", block.NETHERRACK], ["0,70,1", block.NETHERRACK],
        ["0,69,0", block.AIR],
    ]);
    const read = (x: number, y: number, z: number) => points.get([x, y, z].join(","));
    assert.equal(springMaterial(read, 0, 70, 0), "air");
    points.set("0,70,0", block.NETHERRACK);
    assert.equal(springMaterial(read, 0, 70, 0), "netherrack");
    points.set("0,69,0", block.STILL_LAVA);
    assert.equal(springMaterial(read, 0, 70, 0), undefined);
});

test("real signed owners get unique, order-independent upper lava and glowstone", () => {
    const seed = 1024n, generator = new BetaNetherGenerator(seed);
    const cache = new Map();
    let upperSprings = 0, glowstone = 0, fires = 0;
    const mushrooms = new Set<string>();
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
        const terrain = populationHalo({ x, z }).map((chunk) => {
            const key = chunk.x + "," + chunk.z;
            if (!cache.has(key)) cache.set(key, generator.generate(chunk.x, chunk.z));
            return cache.get(key);
        });
        function plan(order: typeof terrain) {
            const work = planNetherPopulation(seed, { x, z }, order);
            for (let result = work.next(); ; result = work.next()) if (result.done) return result.value;
        }
        const points = plan(terrain);
        assert.deepEqual(points, plan([...terrain].reverse()));
        const unique = new Set();
        for (const p of points) {
            assert.equal(Math.floor(p.x / 16), x);
            assert.equal(Math.floor(p.z / 16), z);
            unique.add([p.x, p.y, p.z].join(","));
            if (p.kind === "spring" && p.y > 31) upperSprings++;
            if (p.kind === "glowstone") glowstone++;
            if (p.kind === "fire") {
                assert.equal(p.replaces, "air");
                assert.ok(p.y > 0 && p.y < 127);
                fires++;
            }
            if (p.kind.endsWith("_mushroom")) {
                assert.equal(p.replaces, "air");
                assert.ok(p.y > 0 && p.y < 127);
                mushrooms.add(p.kind);
            }
        }
        assert.equal(points.length, unique.size);
    }
    assert.ok(upperSprings > 0, "expected visible-height springs");
    assert.ok(glowstone > 0, "expected native-size glowstone clusters");
    assert.ok(fires > 0, "expected scattered floor fire");
    assert.deepEqual([...mushrooms].sort(), ["brown_mushroom", "red_mushroom"]);
});
