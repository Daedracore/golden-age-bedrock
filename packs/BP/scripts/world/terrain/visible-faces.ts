import { blockIndex } from "./terrain.js";
import { SURFACE_Y } from "./stream-policy.js";

const opaque=new Uint8Array(256);
for(const id of [1,2,3,7,12,13,14,15,16,21,24,56,73,134,135])opaque[id]=1;

// Six connected opaque neighbours guarantee the voxel cannot contribute an exterior face.
export function hiddenRock(blocks: Uint8Array): Uint8Array {
    const hidden=new Uint8Array(blocks.length);
    for(let x=1;x<15;x++)for(let z=1;z<15;z++)for(let y=SURFACE_Y+1;y<127;y++){
        const i=blockIndex(x,y,z);
        hidden[i]=opaque[blocks[i]]&opaque[blocks[i-1]]&opaque[blocks[i+1]]
            &opaque[blocks[i-128]]&opaque[blocks[i+128]]&opaque[blocks[i-2048]]&opaque[blocks[i+2048]];
    }
    return hidden;
}
