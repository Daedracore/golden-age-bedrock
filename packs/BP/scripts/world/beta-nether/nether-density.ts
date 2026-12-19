// Java Beta Nether density, independently expressed using
// Goldenrock's existing Perlin and Java-compatible random implementation.
import {JavaRandom} from '../terrain/java-random.js';
import {PerlinOctaves} from '../terrain/noise.js';

import { NETHER_BLOCK, NETHER_CHUNK_WIDTH as WIDTH, NETHER_HEIGHT as HEIGHT, netherBlockIndex } from './nether-chunk.js';

const GRID_XZ = 5, GRID_Y = 17;
const { NETHERRACK, STILL_LAVA, BEDROCK, GRAVEL, SOUL_SAND } = NETHER_BLOCK;
const LAVA_HEIGHT = 32;
const HORIZONTAL_FREQUENCY = 684.412;
const VERTICAL_FREQUENCY = 2053.236;

const densityIndex=(x:number,y:number,z:number)=>(x*GRID_XZ+z)*GRID_Y+y;
const lastInteriorPlane=GRID_Y-4;
const verticalBias=Array.from({length:GRID_Y},(_,y)=>{
  const edge=Math.min(y,GRID_Y-1-y);
  const thickness=Math.max(0,4-edge);
  return 2*Math.cos(y*Math.PI*6/GRID_Y)-10*thickness*thickness*thickness;
});

export class NetherDensity {
  private readonly lower:PerlinOctaves;
  private readonly upper:PerlinOctaves;
  private readonly choice:PerlinOctaves;
  private readonly deposits:PerlinOctaves;
  private readonly mantleThickness:PerlinOctaves;

  constructor(seed:bigint){
    const rng=new JavaRandom(seed);
    this.lower=new PerlinOctaves(rng,16);
    this.upper=new PerlinOctaves(rng,16);
    this.choice=new PerlinOctaves(rng,8);
    this.deposits=new PerlinOctaves(rng,4);
    this.mantleThickness=new PerlinOctaves(rng,4);
  }

  grid(cx:number,cz:number){
    const startX=cx*4,startZ=cz*4;
    const h=HORIZONTAL_FREQUENCY,v=VERTICAL_FREQUENCY;
    const low=this.lower.grid(startX,0,startZ,GRID_XZ,GRID_Y,GRID_XZ,h,v,h);
    const high=this.upper.grid(startX,0,startZ,GRID_XZ,GRID_Y,GRID_XZ,h,v,h);
    const selector=this.choice.grid(startX,0,startZ,GRID_XZ,GRID_Y,GRID_XZ,h/80,v/60,h/80);
    const field=new Float64Array(low.length);
    for(let i=0;i<field.length;i++){
      const y=i%GRID_Y, blend=(selector[i]/10+1)/2;
      const a=low[i]/512,b=high[i]/512;
      const weighted=blend<0?a:blend>1?b:a+(b-a)*blend;
      const value=weighted-verticalBias[y];
      const taper=Math.fround(Math.max(0,y-lastInteriorPlane)/3);
      field[i]=taper===0?value:value*(1-taper)-10*taper;
    }
    return field;
  }

  base(cx:number,cz:number){
    const grid=this.grid(cx,cz),blocks=new Uint8Array(WIDTH*WIDTH*HEIGHT);
    for(let ix=0;ix<4;ix++)for(let iz=0;iz<4;iz++)for(let iy=0;iy<16;iy++){
      const a=densityIndex(ix,iy,iz),b=a+GRID_Y,c=a+GRID_XZ*GRID_Y,d=c+GRID_Y;
      let za=grid[a],zb=grid[b],zc=grid[c],zd=grid[d];
      const va=(grid[a+1]-za)/8,vb=(grid[b+1]-zb)/8,vc=(grid[c+1]-zc)/8,vd=(grid[d+1]-zd)/8;
      for(let dy=0;dy<8;dy++){
        const y=iy*8+dy,fluid=y<LAVA_HEIGHT?STILL_LAVA:0;
        let near=za,far=zb;
        const da=(zc-za)/4,db=(zd-zb)/4;
        for(let dx=0;dx<4;dx++){
          let density=near;
          const dzStep=(far-near)/4,x=ix*4+dx;
          for(let dz=0;dz<4;dz++){
            blocks[netherBlockIndex(x,y,iz*4+dz)]=density>0?NETHERRACK:fluid;
            density+=dzStep;
          }
          near+=da;far+=db;
        }
        za+=va;zb+=vb;zc+=vc;zd+=vd;
      }
    }
    return blocks;
  }

  surface(cx:number,cz:number,blocks=this.base(cx,cz)){
    const originX=cx*WIDTH,originZ=cz*WIDTH,frequency=1/32;
    const soulBands=this.deposits.grid(originX,originZ,0,WIDTH,WIDTH,1,frequency,frequency,1);
    const gravelBands=this.deposits.grid(originX,109.0134,originZ,WIDTH,1,WIDTH,frequency,1,frequency);
    const mantle=this.mantleThickness.grid(originX,originZ,0,WIDTH,WIDTH,1,frequency*2,frequency*2,frequency*2);
    const rng=new JavaRandom(BigInt(cx)*341873128712n+BigInt(cz)*132897987541n);
    // The legacy traversal makes the bedrock caps and cover choices share one
    // chunk-local random stream. In particular the roof short-circuits the floor roll.
    for(let z=0;z<WIDTH;z++)for(let x=0;x<WIDTH;x++){
      const column=x*WIDTH+z;
      const addSoul=soulBands[column]+rng.nextDouble()*.2>0;
      const addGravel=gravelBands[column]+rng.nextDouble()*.2>0;
      const depth=Math.trunc(mantle[column]/3+3+rng.nextDouble()*.25);
      let layer = -1;
      let cover: typeof NETHER_BLOCK[keyof typeof NETHER_BLOCK] = NETHERRACK;
      let fill: typeof NETHERRACK | typeof SOUL_SAND = NETHERRACK;
      for(let y=HEIGHT-1;y>=0;y--){
        const i=column*HEIGHT+y;
        if(y>=HEIGHT-1-rng.nextInt(5)||y<=rng.nextInt(5)){blocks[i]=BEDROCK;continue;}
        const id=blocks[i];
        if(id===0){layer=-1;continue;}
        if(id!==NETHERRACK)continue;
        if(layer===-1){
          if(depth<=0){cover=0;fill=NETHERRACK;}
          else if(y>=60&&y<=65){
            fill=addSoul?SOUL_SAND:NETHERRACK;
            cover=addSoul?SOUL_SAND:addGravel?GRAVEL:NETHERRACK;
          }
          if(y<64&&cover===0)cover=STILL_LAVA;
          layer=depth;
          blocks[i]=y>=63?cover:fill;
        }else if(layer>0){
          layer--;
          blocks[i]=fill;
        }
      }
    }
    return blocks;
  }
}
