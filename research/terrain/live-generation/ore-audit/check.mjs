import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const records=process.argv.slice(2).flatMap(p=>readFileSync(p,'utf8').trim().split('\n').map(line=>JSON.parse(line)));
if(records.length<3)throw Error('Use at least three independent seed windows');
const sum=(a)=>a.reduce((x,y)=>x+y,0);
const q=(a,p)=>{const target=sum(a)*p;let n=0;return a.findIndex(x=>(n+=x)>=target);};
const fraction=(a,y0,y1)=>sum(a.slice(y0,y1+1))/sum(a);
for(const ore of Object.keys(records[0].java.ores)){
  const [a,b]=['java','goldenrock'].map(dim=>records.reduce((s,r)=>{
    const o=r[dim].ores[ore];s.total+=o.total;s.cave+=o.cave;
    for(let y=0;y<128;y++)s.depths[y]+=o.depths[y];
    return s;
  },{total:0,cave:0,depths:Array(128).fill(0)}));
  assert(Math.abs(b.total/a.total-1)<.04,`${ore} total outside tolerance`);
  for(const p of [.1,.5,.9])assert(Math.abs(q(a.depths,p)-q(b.depths,p))<=2,`${ore} q${p} drifted`);
  if(ore==='diamond'){
    assert(Math.abs(b.cave/a.cave-1)<.15,'cave diamond availability outside tolerance');
    for(const [y0,y1] of [[11,12],[5,15]]){
      assert(Math.abs(fraction(a.depths,y0,y1)-fraction(b.depths,y0,y1))<.02,
        `diamond Y${y0} to Y${y1} distribution drifted`);
    }
  }
  console.log(ore,{java:a.total,goldenrock:b.total,javaCave:a.cave,goldenrockCave:b.cave,
    javaMedianY:q(a.depths,.5),goldenrockMedianY:q(b.depths,.5)});
}
