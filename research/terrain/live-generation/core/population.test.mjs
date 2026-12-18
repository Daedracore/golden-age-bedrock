import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BetaPopulation,betaBiome,oreRules,trees} from './population.ts';
import {BetaTerrain} from './terrain.ts';
import {BetaCaves} from './caves.ts';

test('Beta lookup has distinct cold, wet, dry and forest zones',()=>{
  assert.equal(betaBiome(.2,.7),'tundra');
  assert.equal(betaBiome(.4,.9),'taiga');
  assert.equal(betaBiome(.68,.97),'swampland');
  assert.equal(betaBiome(.99,.02),'desert');
  assert.equal(betaBiome(.87,.8),'forest');
  assert.equal(betaBiome(1,1),'rainforest');
});
test('population is reproducible across exploration order and changes only eligible material',()=>{
  const treeIds=new Set(Object.values(trees).flat());
  const oreIds=new Set(oreRules.map(r=>r.id));
  const seen=new Set();
  const seed=-1623774494n, terrain=new BetaTerrain(seed), caves=new BetaCaves(seed);
  const a=new BetaPopulation(seed,terrain),b=new BetaPopulation(seed,terrain);
  const coords=Array.from({length:25},(_,i)=>[Math.floor(i/5)-2,i%5-2]);
  const base=(x,z)=>caves.carve(x,z,terrain.surface(x,z));
  const check=new Map(coords.map(([x,z])=>{
    const initial=base(x,z), populated=a.populate(x,z,initial.slice());
    for(let i=0;i<initial.length;i++)if(initial[i]!==populated[i]){
      const id=populated[i];
      seen.add(id);
      if(oreIds.has(id))assert.equal(initial[i],1);
      else if(treeIds.has(id))assert.equal(initial[i],0);
      else assert((id===3&&[1,2].includes(initial[i]))||(id===13&&initial[i]===1));
    }
    return [x+','+z,populated];
  }));
  for(const [x,z] of coords.reverse())assert.deepEqual(b.populate(x,z,base(x,z)),check.get(x+','+z));
  for(const id of [...oreIds,17,18,130,131])assert(seen.has(id),`missing feature ${id}`);
});
