// Research only. Seeded Nether density, independently expressed using
// Goldenrock's existing Perlin and Java-compatible random implementation.
import {JavaRandom} from '../../packs/BP/scripts/world/terrain/java-random.js';
import {PerlinOctaves} from '../../packs/BP/scripts/world/terrain/noise.js';

const GRID_XZ = 5, GRID_Y = 17, WIDTH = 16, HEIGHT = 128;
const NETHERRACK = 87, STILL_LAVA = 11;
const LAVA_HEIGHT = 32;
const HORIZONTAL_FREQUENCY = 684.412;
const VERTICAL_FREQUENCY = 2053.236;

const densityIndex=(x:number,y:number,z:number)=>(x*GRID_XZ+z)*GRID_Y+y;
const blockIndex=(x:number,y:number,z:number)=>(x*WIDTH+z)*HEIGHT+y;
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

  constructor(seed:bigint){
    const rng=new JavaRandom(seed);
    this.lower=new PerlinOctaves(rng,16);
    this.upper=new PerlinOctaves(rng,16);
    this.choice=new PerlinOctaves(rng,8);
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
            blocks[blockIndex(x,y,iz*4+dz)]=density>0?NETHERRACK:fluid;
            density+=dzStep;
          }
          near+=da;far+=db;
        }
        za+=va;zb+=vb;zc+=vc;zd+=vd;
      }
    }
    return blocks;
  }
}
