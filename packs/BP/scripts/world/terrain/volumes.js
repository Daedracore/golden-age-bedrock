// Coordinates within a 16x128x16 chunk; z is contiguous in the input.
export const index = (x, y, z) => ((x * 128 + y) * 16 + z);
export function decodeRuns(runs) {
  const data = new Uint8Array(32768);
  let cursor = 0;
  for (let i = 0; i < runs.length; i += 2) {
    const [id,n] = [runs[i],runs[i+1]];
    if (!(n > 0 && cursor+n <= data.length)) throw new Error("Invalid fixture RLE");
    data.fill(id, cursor, cursor+n);
    cursor += n;
  }
  if(cursor !== data.length) throw new Error("Incomplete fixture RLE");
  return data;
}
export function* coalesce(blocks) {
  const left = blocks.slice();
  for (let y=0;y<128;y++) for(let x=0;x<16;x++) for(let z=0;z<16;z++){
    const id=left[index(x,y,z)];
    if(!id) continue; // Chunk is initially void; never write air.
    let z1=z+1, x1=x+1, y1=y+1;
    while(z1<16 && left[index(x,y,z1)]===id) z1++;
    const strip = (xx,yy) => {
      for(let zz=z;zz<z1;zz++) if(left[index(xx,yy,zz)]!==id) return false;
      return true;
    };
    while(x1<16 && strip(x1,y)) x1++;
    layers: while(y1<128) {
      for(let xx=x;xx<x1;xx++) if(!strip(xx,y1)) break layers;
      y1++;
    }
    for(let xx=x;xx<x1;xx++) for(let yy=y;yy<y1;yy++)
      left.fill(0,index(xx,yy,z),index(xx,yy,z)+z1-z);
    yield {id,x,y,z,x1:x1-1,y1:y1-1,z1:z1-1};
  }
}

export const EXPLICIT_AIR = 255;

// Fill stone-dense slabs once; then patch exceptions instead of drawing hundreds of stone islands around every ore and cave.
export function* baseAndPatch(blocks) {
  const edits=blocks.slice();
  const size=16;
  let first=-1;
  for(let low=0;low<128;low+=size){
    let stone=0;
    for(let x=0;x<16;x++)for(let y=low;y<low+size;y++){
      const start=index(x,y,0);
      for(let z=0;z<16;z++)if(blocks[start+z]===1)stone++;
    }
    if(stone>=.65*size*256){
      if(first<0)first=low;
      for(let x=0;x<16;x++)for(let y=low;y<low+size;y++){
        const start=index(x,y,0);
        for(let z=0;z<16;z++){
          const i=start+z,id=blocks[i];
          edits[i]=id===1?0:id===0?EXPLICIT_AIR:id;
        }
      }
    }else if(first>=0){
      yield {id:1,x:0,y:first,z:0,x1:15,y1:low-1,z1:15};
      first=-1;
    }
    yield;
  }
  if(first>=0)yield {id:1,x:0,y:first,z:0,x1:15,y1:127,z1:15};
  yield* coalesce(edits);
}
