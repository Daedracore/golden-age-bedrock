import assert from 'node:assert/strict';
import {test} from 'node:test';
import {JavaRandom} from '../../packs/BP/scripts/world/terrain/java-random.js';
import {PerlinOctaves} from '../../packs/BP/scripts/world/terrain/noise.js';
import {BetaTerrain} from '../../packs/BP/scripts/world/terrain/terrain.js';

test('cached vertical descriptors are bit-exact across scales and changing axes',()=>{
    for(const seed of [0n,-1n,918247736932172523n,-351748306235158001n,9223372036854775807n]){
        const base=new PerlinOctaves(new JavaRandom(seed),16);
        const fast=new PerlinOctaves(new JavaRandom(seed),16,true);
        for(const [x,y,z,ny] of [[0,0,0,17],[-9,0,4,17],[21,-12,-13,17],[22,-12,-12,17],[2,0,1,1],[1000000,21,-1490000,13]]){
            for(const d of [0.03125,8.55515,684.412]){
                assert.deepEqual(fast.grid(x,y,z,5,ny,5,d,d,d),base.grid(x,y,z,5,ny,5,d,d,d));
            }
        }
        const a=new BetaTerrain(seed,true,true),b=new BetaTerrain(seed,true,true,true);
        for(const [x,z] of [[3,-5],[-12,14],[0,0],[0,-1],[120301,-77794]]){
            assert.deepEqual(b.surface(x,z),a.surface(x,z));
        }
    }
});
