import {test} from 'node:test';
import assert from 'node:assert/strict';
import {index} from './volumes.mjs';
import {hybridPlan} from './placement-plans.mjs';

test('batch plan preserves every non-air block and never overlaps',()=>{
  const a=new Uint8Array(32768),b=a.slice();
  for(let x=0;x<16;x++)for(let y=0;y<128;y++)for(let z=0;z<16;z++){
    a[index(x,y,z)]= y===0?7: y<64&&x*z%19<16?1:y===65?(x%3===0?12:2):0;
  }
  const put=({x,y,z},id)=>{const i=index(x,y,z);assert.equal(b[i],0);b[i]=id;};
  for(const op of hybridPlan(a)){
    if(op.positions){
      assert(op.positions.length<=256);
      for(const pt of op.positions)put(pt,op.id);
    }else for(let x=op.x;x<=op.x1;x++)for(let y=op.y;y<=op.y1;y++)for(let z=op.z;z<=op.z1;z++)put({x,y,z},op.id);
  }
  assert.deepEqual(a,b);
});
