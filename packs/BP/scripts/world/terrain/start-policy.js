export const FRESH_TICKS=200;

export function startMode(previous,absoluteTick){
  if(previous==='fresh'||previous==='manual')return previous;
  return Number.isFinite(absoluteTick)&&absoluteTick>=0&&absoluteTick<=FRESH_TICKS?'fresh':'manual';
}

export function defaultBetaSeed(engineSeed,random=Math.random){
  if(typeof engineSeed==='string'&&/^[+-]?\d+$/.test(engineSeed))return engineSeed;
  const word=()=>BigInt(Math.floor(random()*0x100000000));
  return BigInt.asIntN(64,(word()<<32n)|word()).toString();
}
