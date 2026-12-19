import assert from "node:assert/strict";
import { test } from "node:test";
import { blockIndex } from "../../packs/BP/scripts/world/terrain/terrain.js";
import { hiddenRock } from "../../packs/BP/scripts/world/terrain/visible-faces.js";
import { SURFACE_Y } from "../../packs/BP/scripts/world/terrain/stream-policy.js";

test("an opaque mountain can omit hidden interiors but preserves peaks, rim and water cave faces",()=>{
    const blocks=new Uint8Array(32768);
    for(let x=0;x<16;x++)for(let z=0;z<16;z++)for(let y=SURFACE_Y;y<=119;y++)
        blocks[blockIndex(x,y,z)]=1;
    blocks[blockIndex(9,90,8)]=9;
    blocks[blockIndex(9,110,8)]=0;
    const hidden=hiddenRock(blocks);
    assert.equal(hidden[blockIndex(8,85,8)],1);
    for(const pos of [[8,119,8],[0,90,8],[8,SURFACE_Y,8],[8,90,8],[8,110,8]])
        assert.equal(hidden[blockIndex(pos[0],pos[1],pos[2])],0);
});
