import assert from "node:assert/strict";
import { test } from "node:test";
import { JavaRandom } from "../../packs/BP/scripts/world/terrain/java-random.js";
import { betaTreePlantingRate } from "../../packs/BP/scripts/world/terrain/population.js";
import { spruceProfile } from "../../packs/BP/scripts/world/terrain/spruce.js";

test("taiga mixes pine and tiered spruce, with leaf tips above their trunks",()=>{
    let pine=0,tiered=0;
    const shapes=new Set<string>();
    for(let i=0;i<600;i++){
        const seed=BigInt(i)*14879n;
        const tree=spruceProfile(new JavaRandom(seed));
        assert.deepEqual(spruceProfile(new JavaRandom(seed)),tree);
        shapes.add(tree.form+":"+tree.layers.join(","));
        assert.ok(tree.trunk<=tree.height);
        assert.equal(tree.radius,Math.max(...tree.layers));
        if(tree.form==="pine"){
            pine++;
            assert.ok(tree.height>=7&&tree.height<=11);
            assert.equal(tree.trunk,tree.height-1);
            assert.deepEqual(tree.layers.slice(0,2),[0,1]);
        }else{
            tiered++;
            assert.ok(tree.height>=6&&tree.height<=9);
            assert.ok(tree.layers.length>=5);
        }
    }
    assert.ok(pine>=160&&pine<=250);
    assert.ok(tiered>pine);
    assert.ok(shapes.size>10);
});

test("plains stay naturally open, while forest and taiga still plant trees",()=>{
    assert.equal(betaTreePlantingRate("plains"),0);
    assert.equal(betaTreePlantingRate("desert"),0);
    assert.ok(betaTreePlantingRate("forest")>betaTreePlantingRate("shrubland"));
    assert.ok(betaTreePlantingRate("taiga")>0);
});
