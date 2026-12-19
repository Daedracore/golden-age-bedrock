import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BetaCaves} from '../../packs/BP/scripts/world/terrain/caves.js';
import {BetaPopulation} from '../../packs/BP/scripts/world/terrain/population.js';
import {BetaTerrain} from '../../packs/BP/scripts/world/terrain/terrain.js';

test('vein row kernel preserves finished chunks and population order',()=>{
    for(const seed of [0n,-1623774494n,918247736932172523n,-351748306235158001n,9223372036854775807n]){
        const terrain=new BetaTerrain(seed,true,true),caves=new BetaCaves(seed,true);
        const base=new BetaPopulation(seed,terrain),fast=new BetaPopulation(seed,terrain,true,true);
        for(const [x,z] of [[0,0],[-1,0],[0,-1],[-1,-1],[3,-5],[4,-5],[-12,14],[120301,-77794]]){
            const carved=caves.carve(x,z,terrain.surface(x,z));
            assert.deepEqual(fast.populate(x,z,carved.slice()),base.populate(x,z,carved.slice()));
        }
    }
});
