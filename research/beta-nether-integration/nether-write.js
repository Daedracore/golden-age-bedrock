// Disposable BDS adapter. No player or portal state belongs in this module.
import { BlockPermutation, BlockVolume, system } from '@minecraft/server';
import { coalesce, index as writerIndex } from './volumes.js';
import { NetherDensity } from './nether-density.js';
import { NetherCaves } from './nether-caves.js';

const WIDTH = 16, HEIGHT = 128;
const BLOCK_NAMES = new Map([
  [0, 'minecraft:air'], [7, 'minecraft:bedrock'], [11, 'minecraft:lava'],
  [13, 'minecraft:gravel'], [87, 'minecraft:netherrack'], [88, 'minecraft:soul_sand']
]);
const FLOOR_IDS = new Set([7, 13, 87, 88]);
const caveIndex = (x, y, z) => (x * WIDTH + z) * HEIGHT + y;
const gridKey = (x, z) => x + ',' + z;
const chunk = n => Math.floor(n / WIDTH);
const nextTick = () => new Promise(resolve => system.run(resolve));

export function netherChunkArea(target, radius = 1) {
  const cx = chunk(target.x), cz = chunk(target.z);
  return {
    from: { x: (cx-radius)*WIDTH, y: 0, z: (cz-radius)*WIDTH },
    to: { x: (cx+radius+1)*WIDTH-1, y: HEIGHT-1, z: (cz+radius+1)*WIDTH-1 },
  };
}

function tileAt(x, z) {
  return { x: chunk(x), z: chunk(z), lx: x-chunk(x)*WIDTH, lz: z-chunk(z)*WIDTH };
}

function reader(tiles) {
  return (x, y, z) => {
    if (y < 0 || y >= HEIGHT) return undefined;
    const p = tileAt(x, z);
    const tile = tiles.get(gridKey(p.x, p.z));
    return tile?.data[caveIndex(p.lx, y, p.lz)];
  };
}

export async function prepareNetherArea(dimension, seed, target, radius=1) {
  const boundary = netherChunkArea(target,radius);
  const density = new NetherDensity(seed), caves = new NetherCaves(seed), tiles = new Map();
  const started = system.currentTick, solidsWritten = { boxes: 0, blocks: 0 };
  const fluidsWritten = { boxes: 0, blocks: 0 };
  const permutation = new Map();
  let slices = 0, carved = 0;
  for (let cx = chunk(boundary.from.x); cx <= chunk(boundary.to.x); cx++) {
    for (let cz = chunk(boundary.from.z); cz <= chunk(boundary.to.z); cz++) {
      const surface = density.surface(cx, cz);
      const data = surface.slice();
      for (const _ of caves.carveSteps(cx, cz, data)) {
        if (++slices % 24 === 0) await nextTick();
      }
      const ordered = new Uint8Array(data.length);
      for (let x=0; x<WIDTH; x++) for (let y=0; y<HEIGHT; y++) for (let z=0; z<WIDTH; z++) {
        const i=caveIndex(x,y,z);
        if (surface[i] !== data[i]) carved++;
        ordered[writerIndex(x,y,z)] = data[i];
      }
      tiles.set(gridKey(cx, cz), { cx, cz, data, boxes: [...coalesce(ordered)] });
      if(radius>1&&tiles.size%16===0)console.warn('[Goldenrock terrain] NETHER ECOLOGY PREP '+tiles.size+' chunks planned');
    }
  }

  async function pass(accept, counter) {
    let deadline=Date.now()+5, batch=0;
    for (const { cx, cz, boxes } of tiles.values()) for (const box of boxes) {
      if (!accept(box.id)) continue;
      const name=BLOCK_NAMES.get(box.id);
      if (!name) throw Error('Unexpected reference material '+box.id);
      if (!permutation.has(name)) permutation.set(name, BlockPermutation.resolve(name));
      const from={ x:cx*WIDTH+box.x, y:box.y, z:cz*WIDTH+box.z };
      const to={ x:cx*WIDTH+box.x1, y:box.y1, z:cz*WIDTH+box.z1 };
      dimension.fillBlocks(new BlockVolume(from,to), permutation.get(name));
      counter.boxes++;
      counter.blocks += (to.x-from.x+1)*(to.y-from.y+1)*(to.z-from.z+1);
      if (++batch>=80 || Date.now()>=deadline) {
        await nextTick();
        batch=0; deadline=Date.now()+5;
        if(radius>1&&counter.boxes%2000<batch+1)console.warn('[Goldenrock terrain] NETHER ECOLOGY PREP writes '+counter.boxes);
      }
    }
  }

  // Put supports in place first. Bedrock still drops genuine unsupported
  // legacy gravel: preserve that distinction in the native sample report.
  await pass(id=>id!==11 && id!==13, solidsWritten);
  await pass(id=>id===13, solidsWritten);
  await pass(id=>id===11, fluidsWritten);

  const native = { bedrockFloor:0, bedrockRoof:0, netherrack:0, lava:0, compared:0, dryAir:0,
    unsupportedGravelMoved:0 };
  for (const { cx, cz, data } of tiles.values()) {
    for (const [lx,lz] of [[0,0],[3,6],[8,8],[12,3],[15,15]]) {
      for (let y=0; y<HEIGHT; y++) {
        const expected=data[caveIndex(lx,y,lz)];
        const actual=dimension.getBlock({x:cx*WIDTH+lx,y,z:cz*WIDTH+lz})?.typeId;
        if (expected===0) {
          if (actual==='minecraft:air') native.dryAir++;
          continue; // Native lava can flow into initially unfilled cells.
        }
        if (actual!==BLOCK_NAMES.get(expected)) {
          if (expected===13 && (actual==='minecraft:air'||actual==='minecraft:lava'||actual==='minecraft:flowing_lava')) {
            let lowest=y;
            while(lowest>0&&data[caveIndex(lx,lowest-1,lz)]===13)lowest--;
            const support=data[caveIndex(lx,lowest-1,lz)];
            if(support===0||support===11){native.unsupportedGravelMoved++;continue;}
          }
          throw Error('Native write differs at '+JSON.stringify({cx,cz,lx,y,lz,expected,actual}));
        }
        native.compared++;
        if (expected===7 && y===0) native.bedrockFloor++;
        if (expected===7 && y===127) native.bedrockRoof++;
        if (expected===87) native.netherrack++;
        if (expected===11) native.lava++;
      }
    }
    await nextTick();
  }
  if (!carved || !native.dryAir || !native.netherrack || !native.lava ||
      native.bedrockFloor!==tiles.size*5 || native.bedrockRoof!==tiles.size*5) {
    throw Error('Missing cavity, rock, caps, or lava evidence '+JSON.stringify({carved,native}));
  }
  return { readExpected:reader(tiles), chunks:tiles.size, carved, native, solidsWritten, fluidsWritten,
    elapsed:system.currentTick-started };
}

export function findDryFrame(dimension, area, target) {
  const expected=area.readExpected;
  function fits(p) {
    const { x,y,z }=p;
    if (!FLOOR_IDS.has(expected(x,y-1,z+1))) return false;
    // Permit replacing the bottom border with obsidian, but require all above-
    // ground frame cells and the adjacent landing/overhead to be naturally clear.
    for(let dx=-1; dx<=2; dx++) for(let dy=0; dy<=3; dy++) if(expected(x+dx,y+dy,z)!==0)return false;
    if(expected(x,y,z+1)!==0||expected(x,y+1,z+1)!==0)return false;
    const standGround=dimension.getBlock({x,y:y-1,z:z+1})?.typeId;
    if(standGround!==BLOCK_NAMES.get(expected(x,y-1,z+1))) return false;
    for(let dx=-1; dx<=2; dx++)for(let dy=0;dy<=3;dy++)
      if(dimension.getBlock({x:x+dx,y:y+dy,z})?.typeId!=='minecraft:air')return false;
    return dimension.getBlock({x,y,z:z+1})?.typeId==='minecraft:air'&&
      dimension.getBlock({x,y:y+1,z:z+1})?.typeId==='minecraft:air';
  }
  for(let r=0; r<=19; r++)for(let dy=0; dy<=HEIGHT; dy++){
    for(const y of dy===0?[target.y]:[target.y-dy,target.y+dy]){
      if(y<2||y>HEIGHT-5)continue;
      for(let dx=-r;dx<=r;dx++)for(let dz=-r;dz<=r;dz++){
        if(Math.max(Math.abs(dx),Math.abs(dz))!==r)continue;
        const p={x:target.x+dx,y,z:target.z+dz};
        if(fits(p))return p;
      }
    }
  }
  throw Error('No local generated dry frame landing near '+JSON.stringify(target));
}
