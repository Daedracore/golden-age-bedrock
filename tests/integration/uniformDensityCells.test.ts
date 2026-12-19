import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BetaTerrain} from '../../packs/BP/scripts/world/terrain/terrain.js';

test('uniform density cells preserve every base and surface block',()=>{
    const seeds=[0n,-1n,-1623774494n,-351748306235158001n,918247736932172523n,-9223372036854775808n,9223372036854775807n];
    const chunks=[[0,0],[1,0],[0,-1],[-1,-1],[-9,17],[58,-21],[-613,1927],[100000,-170000],[1874998,-1874998]];
    for(const seed of seeds){
        const reference=new BetaTerrain(seed,true), optimized=new BetaTerrain(seed,true,true);
        for(const [x,z] of chunks){
            assert.deepEqual(optimized.base(x,z),reference.base(x,z),`base ${seed} ${x},${z}`);
            assert.deepEqual(optimized.surface(x,z),reference.surface(x,z),`surface ${seed} ${x},${z}`);
        }
    }
});
