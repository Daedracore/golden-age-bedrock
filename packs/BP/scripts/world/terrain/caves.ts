import {JavaRandom} from './java-random.js';

const f=Math.fround;
const table=new Float32Array(65536);
for(let i=0;i<table.length;i++)table[i]=Math.sin((i*Math.PI*2)/65536);
const angleFactor=f(10430.378), pi=f(Math.PI), halfPi=f(Math.PI/2);
const sin=(a:number)=>table[Math.trunc(f(a*angleFactor))&65535];
const cos=(a:number)=>table[Math.trunc(f(f(a*angleFactor)+16384))&65535];
const uniform=(r:JavaRandom)=>(r.nextInt()>>>8)/16777216;
const offset=(x:number,y:number,z:number)=>(x*16+z)*128+y;

type CaveOrigin = {count:number, random:JavaRandom};

export class BetaCaves {
  private readonly xSalt:bigint;
  private readonly zSalt:bigint;
  private readonly seed:bigint;

  private readonly reuse:boolean;
  private readonly origins=new Map<number,Map<number,CaveOrigin|null>>();

  constructor(seed:bigint,reuse=false) {
    this.reuse=reuse;
    this.seed=seed;
    const rng=new JavaRandom(seed);
    const odd=()=>rng.nextLong()/2n*2n+1n;
    this.xSalt=odd();
    this.zSalt=odd();
  }

  private readOrigin(x:number,z:number): CaveOrigin|null {
    const random=new JavaRandom((BigInt(x)*this.xSalt+BigInt(z)*this.zSalt)^this.seed);
    const count=random.nextInt(random.nextInt(random.nextInt(40)+1)+1);
    return random.nextInt(15)===0&&count>0?{count,random}:null;
  }

  private originAt(x:number,z:number): CaveOrigin|null {
    if(!this.reuse)return this.readOrigin(x,z);
    let row=this.origins.get(x);
    if(!row){
      row=new Map();
      this.origins.set(x,row);
      if(this.origins.size>64)this.origins.delete(this.origins.keys().next().value!);
    }
    let origin=row.get(z);
    if(origin===undefined){
      origin=this.readOrigin(x,z);
      row.set(z,origin);
      if(row.size>64)row.delete(row.keys().next().value!);
    }
    // The trace consumes RNG differently for different target chunks, so share only the initial state.
    return origin?{count:origin.count,random:origin.random.copy()}:null;
  }

  carve(cx:number,cz:number,blocks:Uint8Array) {
    const job=this.carveSteps(cx,cz,blocks);
    for(let step=job.next();;step=job.next())if(step.done)return step.value;
  }

  *carveSteps(cx:number,cz:number,blocks:Uint8Array) {
    const ox=cx*16, oz=cz*16;
    // Cave systems can originate outside the target chunk. Replay origin seeds
    for(let sx=cx-8;sx<=cx+8;sx++)for(let sz=cz-8;sz<=cz+8;sz++){
      if(((sz-cz+8)&3)===0)yield;
      const entry=this.originAt(sx,sz);
      if(!entry)continue;
      const {count,random:origin}=entry;
      for(let i=0;i<count;i++){
        const x=sx*16+origin.nextInt(16);
        const y=origin.nextInt(origin.nextInt(120)+8);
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
          const width=f(f(uniform(origin)*2)+uniform(origin));
          this.trace(origin,blocks,ox,oz,x,y,z,width,yaw,pitch,0,0,1);
        }
      }
    }
    return blocks;
  }

  private trace(origin:JavaRandom,blocks:Uint8Array,ox:number,oz:number,
                x:number,y:number,z:number,width:number,yaw:number,pitch:number,
                at:number,end:number,aspect:number) {
    const steps=new JavaRandom(origin.nextLong());
    if(end<=0)end=112-steps.nextInt(28);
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
    const y0=Math.max(1,Math.floor(y-vertical)-1),y1=Math.min(120,Math.floor(y+vertical)+1);
    for(let a=x0;a<x1;a++)for(let b=z0;b<z1;b++){
      const edge=a===x0||a===x1-1||b===z0||b===z1-1;
      for(let c=y1+1;c>=y0-1;c--){
        const id=blocks[offset(a,c,b)];
        if(id===8||id===9)return false;
        if(!edge&&c!==y0-1)c=y0;
      }
    }
    for(let a=x0;a<x1;a++){
      const x2=((a+ox+.5-x)/radius)**2;
      for(let b=z0;b<z1;b++){
        const z2=((b+oz+.5-z)/radius)**2;
        if(x2+z2>=1)continue;
        let grass=false;
        // Beta's geometric Y is one lower than its buffer cursor.
        for(let c=y1-1;c>=y0;c--){
          const v=(c+.5-y)/vertical;
          if(v<=-.7||x2+v*v+z2>=1)continue;
          const p=offset(a,c+1,b), id=blocks[p];
          if(id===2)grass=true;
          if(id!==1&&id!==2&&id!==3)continue;
          blocks[p]=c<10?10:0;
          if(c>=10&&grass&&blocks[p-1]===3)blocks[p-1]=2;
        }
      }
    }
    return true;
  }
}
