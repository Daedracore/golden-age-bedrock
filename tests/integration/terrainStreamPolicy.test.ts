import assert from "node:assert/strict";
import { test } from "node:test";
import { streamIntent, verticalBand } from "../../packs/BP/scripts/world/terrain/stream-policy.js";

test("the two placement bands cover the original chunk without overwriting each other",()=>{
    assert.equal(verticalBand("below").from,verticalBand("full").from);
    assert.equal(verticalBand("surface").to,verticalBand("full").to);
    assert.equal(verticalBand("below").to,verticalBand("surface").from);
    assert.ok(verticalBand("surface").from<64);
});

test("the player and nearest path always get fully generated chunks first",()=>{
    assert.equal(streamIntent(0,0,1,0).intent,"full");
    assert.equal(streamIntent(2,1,1,0).intent,"full");
    assert.equal(streamIntent(4,0,1,0).intent,"surface");
    assert.ok(streamIntent(2,0,1,0).rank<streamIntent(4,0,1,0).rank);
    assert.ok(streamIntent(4,0,1,0).rank<streamIntent(-4,0,1,0).rank);
});
