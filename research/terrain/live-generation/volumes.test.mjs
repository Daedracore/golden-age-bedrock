import {coalesce,decodeRuns,index} from './volumes.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test('air is skipped and a fully solid chunk uses one fill',()=>{
  assert.equal([...coalesce(new Uint8Array(32768))].length,0);
  assert.deepEqual([...coalesce(new Uint8Array(32768).fill(1))],
    [{id:1,x:0,y:0,z:0,x1:15,y1:127,z1:15}]);
});
test('mixed palette volumes are non-overlapping and exactly reconstruct input',()=>{
  let a=new Uint8Array(32768), b=a.slice();
  for(let x=0;x<16;x++) for(let y=0;y<128;y++) for(let z=0;z<16;z++){
    const p=index(x,y,z);
    a[p]=y<63?1+(x*z%5===0):y===70&&x===z?3:0;
  }
  for(const r of coalesce(a)) for(let x=r.x;x<=r.x1;x++)
    for(let y=r.y;y<=r.y1;y++) for(let z=r.z;z<=r.z1;z++){
      const p=index(x,y,z);assert.equal(b[p],0);b[p]=r.id;
    }
  assert.deepEqual(a,b);
});
test('untrusted RLE must fill exactly one chunk',()=>{
  assert.throws(()=>decodeRuns([2,32767]));
  assert.throws(()=>decodeRuns([1,32769]));
  assert.equal(decodeRuns([1,32768])[32767],1);
});
