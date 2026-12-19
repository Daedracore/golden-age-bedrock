import assert from "node:assert/strict";
import { test } from "node:test";
import {cameraPriorityRank,streamIntent} from "../../packs/BP/scripts/world/terrain/stream-policy.js";

test("camera priority changes only distant surface work, not walkable terrain",()=>{
    const near=streamIntent(1,1,1,0);
    assert.equal(cameraPriorityRank(near,1,1,-1,-.8),near.rank);
    const east=streamIntent(4,0,1,0);
    assert.ok(cameraPriorityRank(east,4,0,1,0)<east.rank);
    assert.ok(cameraPriorityRank(east,4,0,-1,0)>east.rank);
    assert.ok(cameraPriorityRank(east,4,0,1,0)>near.rank);
});
