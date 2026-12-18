import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mark,completed,completionKey,near} from './chunk-state.mjs';
test('all nearby negative/positive coordinates have different locations',()=>{
  const keys=new Set();
  for(let x=-33;x<=33;x++)for(let z=-33;z<=33;z++){
    const {region,digit,mask}=completionKey(x,z);
    const label=[region,digit,mask].join('/');
    assert(!keys.has(label)); keys.add(label);
  }
});
test('commits preserve other bits and do not set a neighbour',()=>{
  let s=mark(undefined,0,1);s=mark(s,63,8);s=mark(s,0,4);
  assert(completed(s,0,1));assert(completed(s,0,4));assert(completed(s,63,8));
  assert(!completed(s,0,2));assert(!completed(s,62,8));
  assert.equal(mark(s,0,1),s);
});
test('front-first ordering does not deprioritize the current chunk',()=>{
  const q=near(-1,0,1,0);
  assert.deepEqual(q[0],{x:-1,z:0,score:0});
  assert(q.findIndex(p=>p.x===0&&p.z===0)<q.findIndex(p=>p.x===-2&&p.z===0));
});
