import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BetaCaves} from '../../packs/BP/scripts/world/terrain/caves.js';
import {BetaPopulation} from '../../packs/BP/scripts/world/terrain/population.js';
import {BetaTerrain,blockIndex} from '../../packs/BP/scripts/world/terrain/terrain.js';
import {SURFACE_Y} from '../../packs/BP/scripts/world/terrain/stream-policy.js';

test('bounded population exactly composes both bands in either order',()=>{
    const finish=(steps:Generator)=>{
        for(let n=steps.next();!n.done;n=steps.next()){}
    };
    for(const seed of [0n,-1623774494n,918247736932172523n,-351748306235158001n]){
        const terrain=new BetaTerrain(seed,true,true),caves=new BetaCaves(seed,true);
        const full=new BetaPopulation(seed,terrain,true,false);
        const bounded=new BetaPopulation(seed,terrain,true,true,true,true);
        for(const [x,z] of [[0,0],[-1,0],[0,-1],[-1,-1],[1,2],[4,-5],[-12,14],[120301,-77794]]){
            const carved=caves.carve(x,z,terrain.surface(x,z));
            const want=full.populate(x,z,carved.slice()),upper=carved.slice(),lower=carved.slice();
            finish(bounded.steps(x,z,upper,SURFACE_Y,128));
            finish(bounded.steps(x,z,lower,0,SURFACE_Y));
            for(let a=0;a<16;a++)for(let b=0;b<16;b++){
                const start=blockIndex(a,0,b);
                assert.deepEqual(upper.subarray(start,start+SURFACE_Y),carved.subarray(start,start+SURFACE_Y));
                assert.deepEqual(lower.subarray(start+SURFACE_Y,start+128),carved.subarray(start+SURFACE_Y,start+128));
            }
            finish(bounded.steps(x,z,upper,0,SURFACE_Y));
            finish(bounded.steps(x,z,lower,SURFACE_Y,128));
            assert.deepEqual(upper,want);
            assert.deepEqual(lower,want);
        }
    }
});
