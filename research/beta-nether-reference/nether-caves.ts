// Research-only Nether cave pass. Reuses Goldenrock's Beta tunnel integration
// and its single-precision math, with the verified Nether-specific parameters.
import { JavaRandom } from '../../packs/BP/scripts/world/terrain/java-random.js';

const f=Math.fround;
const table=new Float32Array(65536);
for(let i=0;i<table.length;i++)table[i]=Math.sin((i*Math.PI*2)/65536);
const angleFactor=f(10430.378), pi=f(Math.PI), halfPi=f(Math.PI/2);
const sin=(a:number)=>table[Math.trunc(f(a*angleFactor))&65535];
const cos=(a:number)=>table[Math.trunc(f(f(a*angleFactor)+16384))&65535];
const uniform=(r:JavaRandom)=>(r.nextInt()>>>8)/16777216;

const ORIGIN_RADIUS = 8;
const NETHERRACK = 87, FLOWING_LAVA = 10, STILL_LAVA = 11;
const DIRT = 3, GRASS = 2, AIR = 0;
const CHUNK_WIDTH = 16, WORLD_HEIGHT = 128;
const TUNNEL_CEILING = 120;
const offset = (x: number, y: number, z: number) => (x * CHUNK_WIDTH + z) * WORLD_HEIGHT + y;

export class NetherCaves {
  private readonly xSalt: bigint;
  private readonly zSalt: bigint;

  private readonly seed: bigint;

  constructor(seed: bigint) {
    this.seed = seed;
    const rng = new JavaRandom(seed);
    const odd = () => rng.nextLong() / 2n * 2n + 1n;
    this.xSalt = odd();
    this.zSalt = odd();
  }

  carve(cx:number,cz:number,blocks:Uint8Array) {
    const job=this.carveSteps(cx,cz,blocks);
    for(let step=job.next();;step=job.next())if(step.done)return step.value;
  }

  *carveSteps(cx:number,cz:number,blocks:Uint8Array) {
    const ox = cx * CHUNK_WIDTH, oz = cz * CHUNK_WIDTH;
    // Cave systems can originate outside the target chunk. Replay origin seeds
    for (let sx = cx - ORIGIN_RADIUS; sx <= cx + ORIGIN_RADIUS; sx++) {
      for (let sz = cz - ORIGIN_RADIUS; sz <= cz + ORIGIN_RADIUS; sz++) {
        if (((sz - cz + ORIGIN_RADIUS) & 3) === 0) yield;
        const origin = new JavaRandom((BigInt(sx) * this.xSalt + BigInt(sz) * this.zSalt) ^ this.seed);
        const count = origin.nextInt(origin.nextInt(origin.nextInt(10) + 1) + 1);
        if (origin.nextInt(5) !== 0) continue;
        for(let i=0;i<count;i++){
          const x=sx*16+origin.nextInt(16);
          const y=origin.nextInt(WORLD_HEIGHT);
          const z=sz*16+origin.nextInt(16);
          let tunnels=1;
          if(origin.nextInt(4)===0){
            const width=f(1+f(uniform(origin)*6));
            this.trace(origin,blocks,ox,oz,x,y,z,width,0,0,-1,0,.5);
            tunnels+=origin.nextInt(4);
          }
          for(let branch=0;branch<tunnels;branch++){
            const yaw=f(f(uniform(origin)*pi)*2);
            const pitch=f(f(f(uniform(origin)-.5)*2)/8);
            const width=f(f(f(uniform(origin)*2)+uniform(origin))*2);
            this.trace(origin,blocks,ox,oz,x,y,z,width,yaw,pitch,0,0,.5);
          }
        }
      }
    }
    return blocks;
  }

  private trace(origin:JavaRandom,blocks:Uint8Array,ox:number,oz:number,
                x:number,y:number,z:number,width:number,yaw:number,pitch:number,
                at:number,end:number,aspect:number) {
    const steps=new JavaRandom(origin.nextLong());
    if (end <= 0) {
      const maxLength = (ORIGIN_RADIUS - 1) * CHUNK_WIDTH;
      end = maxLength - steps.nextInt(maxLength / 4);
    }
    const chamber=at===-1;
    if(chamber)at=end>>1;
    const fork=steps.nextInt(end>>1)+(end>>2), slow=steps.nextInt(6)===0;
    let yawRate=0,pitchRate=0;
    const wobble=(mult:number)=>f(f(f(uniform(steps)-uniform(steps))*uniform(steps))*mult);
    for(;at<end;at++){
      const radius=1.5+f(sin(f(f(at*pi)/end))*width);
      const vertical=radius*aspect;
      x+=f(cos(yaw)*cos(pitch));
      y+=sin(pitch);
      z+=f(sin(yaw)*cos(pitch));
      pitch=f(f(pitch*f(slow?.92:.7))+f(pitchRate*f(.1)));
      yaw=f(yaw+f(yawRate*f(.1)));
      pitchRate=f(f(pitchRate*f(.9))+wobble(2));
      yawRate=f(f(yawRate*.75)+wobble(4));
      if(!chamber&&at===fork&&width>1) {
        for(const turn of [-halfPi,halfPi]){
          const childWidth=f(f(uniform(steps)*.5)+.5);
          this.trace(origin,blocks,ox,oz,x,y,z,childWidth,f(yaw+turn),f(pitch/3),at,end,1);
        }
        return;
      }
      if(!chamber&&steps.nextInt(4)===0)continue;
      const dx=x-(ox+8),dz=z-(oz+8);
      const reach=f(f(width+2)+16);
      if(dx*dx+dz*dz-(end-at)**2>reach*reach)return;
      if(Math.abs(dx)>16+radius*2||Math.abs(dz)>16+radius*2)continue;
      if(!this.ellipsoid(blocks,ox,oz,x,y,z,radius,vertical))continue;
      if(chamber)return;
    }
  }

  private ellipsoid(blocks:Uint8Array,ox:number,oz:number,x:number,y:number,z:number,
                    radius:number,vertical:number) {
    const x0=Math.max(0,Math.floor(x-radius)-ox-1),x1=Math.min(16,Math.floor(x+radius)-ox+1);
    const z0=Math.max(0,Math.floor(z-radius)-oz-1),z1=Math.min(16,Math.floor(z+radius)-oz+1);
    const y0=Math.max(1,Math.floor(y-vertical)-1),y1=Math.min(TUNNEL_CEILING,Math.floor(y+vertical)+1);
    for(let a=x0;a<x1;a++)for(let b=z0;b<z1;b++){
      const edge=a===x0||a===x1-1||b===z0||b===z1-1;
      for(let c=y1+1;c>=y0-1;c--){
        const id=blocks[offset(a,c,b)];
        if (id === FLOWING_LAVA || id === STILL_LAVA) return false;
        if(!edge&&c!==y0-1)c=y0;
      }
    }
    for(let a=x0;a<x1;a++){
      const x2=((a+ox+.5-x)/radius)**2;
      for(let b=z0;b<z1;b++){
        const z2=((b+oz+.5-z)/radius)**2;
        if(x2+z2>=1)continue;
        // Beta's geometric Y is one lower than its buffer cursor.
        for(let c=y1-1;c>=y0;c--){
          const v=(c+.5-y)/vertical;
          if(v<=-.7||x2+v*v+z2>=1)continue;
          const p=offset(a,c+1,b), id=blocks[p];
          // Unlike the Overworld pass, Nether tunnels do not fill with lava.
          if (id === NETHERRACK || id === DIRT || id === GRASS) blocks[p] = AIR;
        }
      }
    }
    return true;
  }
}
