// Completion state: a 16x16 chunk region uses a 64-character hex bitset.
// No in-memory negative cache; updates merge the current saved value.
export function completionKey(cx,cz) {
  const rx=Math.floor(cx/16), rz=Math.floor(cz/16);
  const bit=(cx-rx*16)*16+(cz-rz*16);
  return {region:'grlive:done:'+rx+':'+rz, digit:bit>>2, mask:1<<(bit&3)};
}
export function completed(value,digit,mask) {
  return typeof value==='string' && (parseInt(value[digit],16)&mask)!==0;
}
export function mark(value,digit,mask) {
  const data=typeof value==='string'?value:'0'.repeat(64);
  if(!/^[0-9a-f]{64}$/.test(data))throw Error('Invalid chunk completion state');
  return data.slice(0,digit)+(parseInt(data[digit],16)|mask).toString(16)+data.slice(digit+1);
}
export function near(cx,cz,vx=0,vz=0,radius=2){
  const list=[];
  for(let dx=-radius;dx<=radius;dx++)for(let dz=-radius;dz<=radius;dz++)
    list.push({x:cx+dx,z:cz+dz,score:(dx*dx+dz*dz)*4-(dx*vx+dz*vz)});
  return list.sort((a,b)=>a.score-b.score);
}
