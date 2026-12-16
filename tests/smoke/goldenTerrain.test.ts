import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {BETA_BLOCK_IDS, BETA_ITEM_IDS} from "../../packs/BP/scripts/policy/betaRegistry.ts";

const read = (path:string) => JSON.parse(readFileSync("packs/BP/"+path+".json","utf8"));
test("native terrain edits have narrow replacement masks and leave ravines alone", () => {
    const files = readdirSync("packs/BP/features");
    assert.ok(!files.includes("canyon_feature.json"));
    for (const name of ["beehive","roofed_tree_with_vines","undecorated_jungle_tree","jungle_bush","fossil","silverfish","deepslate","granite","andesite","diorite","tuff","copper_ore","glow_lichen","grass_double_plant_patch","fern_double_plant_patch"]) {
        const id = name + "_feature";
        const f = read("features/"+id)["minecraft:ore_feature"];
        assert.equal(f.description.identifier,"minecraft:"+id);
        assert.deepEqual(f.replace_rules,[{places_block:"minecraft:air",may_replace:["minecraft:structure_void"]}]);
    }
    const grass = read("features/tall_grass_feature")["minecraft:weighted_random_feature"];
    assert.deepEqual(grass.features,[["ga:short_tuft",1],["ga:empty",5]]);
    const stone = read("features/restore_stone")["minecraft:single_block_feature"];
    assert.deepEqual(stone.may_replace,["minecraft:emerald_ore"]);
    const rule = read("feature_rules/mountain_stone")["minecraft:feature_rules"];
    assert.equal(rule.description.places_feature,stone.description.identifier);
    assert.equal(rule.distribution.iterations,16*16*32);
});
test("classic ore attempts replace stone only", () => {
    for (const [ore,count] of Object.entries({coal:16,iron:8,gold:8,lapis:6,diamond:8,redstone:7})) {
        const id = ore+"_ore";
        const f = read("features/"+id+"_feature")["minecraft:ore_feature"];
        assert.equal(f.count,count);
        assert.deepEqual(f.replace_rules,[{places_block:"minecraft:"+id,may_replace:["minecraft:stone"]}]);
    }
});
test("structure rolls only award era items", () => {
    const paths = readdirSync("packs/BP/loot_tables/chests",{recursive:true,encoding:"utf8"}).filter(p=>p.endsWith(".json"));
    assert.equal(paths.length,35);
    for (const path of paths) {
        for (const pool of read("loot_tables/chests/"+path.slice(0,-5)).pools) {
            assert.ok(pool.rolls.min>0 && pool.rolls.min<=pool.rolls.max);
            for (const item of pool.entries) {
                assert.ok(BETA_BLOCK_IDS.has(item.name)||BETA_ITEM_IDS.has(item.name),path+" "+item.name);
                assert.ok(item.weight>0);
            }
        }
    }
});

test("upper diamond attempts use the measured Beta distribution settings", () => {
    const rule = read("feature_rules/upper_diamond")["minecraft:feature_rules"];
    assert.equal(rule.description.places_feature,"minecraft:diamond_ore_feature");
    assert.equal(rule.distribution.iterations,1);
    assert.equal(rule.distribution.scatter_chance,21);
    assert.deepEqual(rule.distribution.y.extent,[18,20]);
});
