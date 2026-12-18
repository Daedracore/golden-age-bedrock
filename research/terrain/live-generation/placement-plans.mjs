import {coalesce} from './volumes.mjs';

// Preserve large native fills. Group small disconnected fragments into bounded
// lists by material, without repainting existing blocks or filling caves solid.
export function* hybridPlan(blocks, minVolume=32, batchSize=256){
  const sparse=new Map(), later=[];
  for(const box of coalesce(blocks)){
    const n=(box.x1-box.x+1)*(box.y1-box.y+1)*(box.z1-box.z+1);
    const dynamic=[9,10,12,13].includes(box.id);
    if(n>=minVolume){
      if(dynamic)later.push(box);
      else yield box;
      continue;
    }
    let list=sparse.get(box.id);
    if(!list)sparse.set(box.id,list=[]);
    for(let x=box.x;x<=box.x1;x++)for(let y=box.y;y<=box.y1;y++)for(let z=box.z;z<=box.z1;z++)
      list.push({x,y,z});
  }
  for(const [id,list] of sparse){
    for(let i=0;i<list.length;i+=batchSize){
      const entry={id,positions:list.slice(i,i+batchSize)};
      if([9,10,12,13].includes(id))later.push(entry);
      else yield entry;
    }
  }
  later.sort((a,b)=>{
    const material=b=>[12,13].includes(b.id)?0:1;
    return material(a)-material(b)||(a.y??a.positions[0].y)-(b.y??b.positions[0].y);
  });
  yield* later;
}
