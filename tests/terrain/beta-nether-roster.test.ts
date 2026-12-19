import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const spawnRules = new URL("../../packs/BP/spawn_rules/", import.meta.url);
const betaNetherTag = "goldenrock_beta_nether";

test("only ghasts and pig zombies use the Beta Nether spawn tag", () => {
    const scoped = readdirSync(spawnRules)
        .filter((name) => name.endsWith(".json"))
        .filter((name) => readFileSync(new URL(name, spawnRules), "utf8").includes(betaNetherTag))
        .sort();
    assert.deepEqual(scoped, ["ghast.json", "zombie_pigman.json"]);

    for (const [mob, inheritedWeight] of [["ghast", 50], ["zombie_pigman", 100]] as const) {
        const file = readFileSync(new URL(`${mob}.json`, spawnRules), "utf8");
        const rule = JSON.parse(file)["minecraft:spawn_rules"];
        assert.equal(rule.description.identifier, `minecraft:${mob}`);
        assert.equal(rule.description.population_control, "monster");
        const conditions = rule.conditions;
        assert.equal(conditions.length, 2);
        const weights = conditions.map((condition: Record<string, unknown>) => [
            condition["minecraft:biome_filter"],
            condition["minecraft:weight"],
        ]);
        assert.deepEqual(weights, [
            [{ test: "has_biome_tag", operator: "==", value: "nether" }, { default: inheritedWeight }],
            [{ test: "has_biome_tag", operator: "==", value: betaNetherTag }, { default: 10 }],
        ]);
    }
});
