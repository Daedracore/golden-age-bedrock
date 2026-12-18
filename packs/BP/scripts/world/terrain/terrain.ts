import {JavaRandom} from './java-random.js';
import {ClimateOctaves,PerlinOctaves,mix} from './noise.js';

export const blockIndex = (x:number,y:number,z:number) => (x*16+z)*128+y;
const fieldIndex = (x:number,y:number,z:number) => (x*5+z)*17+y;
const clamp=(x:number)=>Math.min(1,Math.max(0,x));
function drain<T>(job:Generator<void,T,void>):T {
  for(let step=job.next();;step=job.next())if(step.done)return step.value;
}

export class BetaTerrain {
  private low:PerlinOctaves;
  private high:PerlinOctaves;
  private selector:PerlinOctaves;
  private beaches:PerlinOctaves;
  private soil:PerlinOctaves;
  private rough:PerlinOctaves;
  private depth:PerlinOctaves;
  private temp:ClimateOctaves;
  private humidity:ClimateOctaves;
  private variation:ClimateOctaves;

  private readonly reuse:boolean;
  private readonly climates=new Map<string,{temperature:Float64Array,humidity:Float64Array}>();
  private readonly fields=new WeakMap<object,Float64Array>();

  private readonly uniformCells:boolean;

  constructor(seed:bigint,reuse=false,uniformCells=false) {
    this.reuse=reuse;
    this.uniformCells=uniformCells;
    const rng=new JavaRandom(seed);
    this.low=new PerlinOctaves(rng,16);
    this.high=new PerlinOctaves(rng,16);
    this.selector=new PerlinOctaves(rng,8);
    this.beaches=new PerlinOctaves(rng,4);
    this.soil=new PerlinOctaves(rng,4);
    this.rough=new PerlinOctaves(rng,10);
    this.depth=new PerlinOctaves(rng,16);
    this.temp=new ClimateOctaves(seed*9871n,4);
    this.humidity=new ClimateOctaves(seed*39811n,4);
    this.variation=new ClimateOctaves(seed*543321n,2);
  }

  climate(cx:number,cz:number) {
    const key=cx+','+cz, cached=this.reuse?this.climates.get(key):undefined;
    if(cached)return cached;
    const x=cx*16,z=cz*16;
    const temperature=this.temp.grid(x,z,16,Math.fround(.025),.25);
    const humidity=this.humidity.grid(x,z,16,Math.fround(.05),1/3);
    const variation=this.variation.grid(x,z,16,.25,10/17);
    for(let i=0;i<256;i++){
      const moisture=variation[i]*1.1+.5;
      const t=(temperature[i]*.15+.7)*.99+moisture*.01;
      temperature[i]=clamp(1-(1-t)*(1-t));
      humidity[i]=clamp((humidity[i]*.15+.5)*.998+moisture*.002);
    }
    const climate={temperature,humidity};
    if(this.reuse){
      this.climates.set(key,climate);
      if(this.climates.size>128)this.climates.delete(this.climates.keys().next().value!);
    }
    return climate;
  }

  densityFieldForPopulation(cx:number,cz:number,climate=this.climate(cx,cz)){
    return drain(this.densitySteps(cx,cz,climate));
  }

  *densitySteps(cx:number,cz:number,climate=this.climate(cx,cz)){
    const canonical=this.reuse&&this.climates.get(cx+','+cz)===climate;
    const cached=canonical?this.fields.get(climate):undefined;
    if(cached)return cached;
    const x=cx*4,z=cz*4, d=684.412;
    const scaleField=this.rough.grid(x,10,z,5,1,5,1.121,1,1.121);
    yield;
    const depthField=this.depth.grid(x,10,z,5,1,5,200,1,200);
    yield;
    const low=this.low.grid(x,0,z,5,17,5,d,d,d);
    yield;
    const high=this.high.grid(x,0,z,5,17,5,d,d,d);
    yield;
    const selector=this.selector.grid(x,0,z,5,17,5,d/80,d/160,d/80);
    yield;
    const field=new Float64Array(425);
    for(let ix=0;ix<5;ix++)for(let iz=0;iz<5;iz++){
      const p=(ix*3+1)*16+iz*3+1;
      const dry=1-climate.temperature[p]*climate.humidity[p];
      const drySquared=dry*dry;
      const col=ix*5+iz;
      let scale=Math.min(1,((scaleField[col]+256)/512)*(1-drySquared*drySquared));
      let depth=depthField[col]/8000;
      if(depth<0)depth=-depth*.3;
      depth=depth*3-2;
      if(depth<0){
        depth=Math.max(-1,depth/2)/1.4/2;
        scale=0;
      } else depth=Math.min(depth,1)/8;
      scale=Math.max(0,scale)+.5;
      const center=17/2+(depth*17/16)*4;
      for(let y=0;y<17;y++){
        let gradient=(y-center)*12/scale;
        if(gradient<0)gradient*=4;
        const i=fieldIndex(ix,y,iz);
        const blend=(selector[i]/10+1)/2;
        let density=(blend<0?low[i]/512:blend>1?high[i]/512:mix(low[i]/512,high[i]/512,blend))-gradient;
        if(y>13){
          const taper=Math.fround((y-13)/3);
          density=density*(1-taper)-10*taper;
        }
        field[i]=density;
      }
    }
    if(canonical)this.fields.set(climate,field);
    return field;
  }

  base(cx:number,cz:number,climate=this.climate(cx,cz)){
    return drain(this.baseSteps(cx,cz,climate));
  }

  *baseSteps(cx:number,cz:number,climate=this.climate(cx,cz)){
    const a=yield* this.densitySteps(cx,cz,climate), blocks=new Uint8Array(32768);
    // Work one coarse cell at a time. Its Y edges are shared by every
    for(let ix=0;ix<4;ix++)for(let iz=0;iz<4;iz++)for(let iy=0;iy<16;iy++){
      if(iy===0)yield;
      const aa0=fieldIndex(ix,iy,iz),ab0=aa0+17,ba0=aa0+85,bb0=ba0+17;
      const a0=a[aa0],a1=a[aa0+1],b0=a[ab0],b1=a[ab0+1];
      const c0=a[ba0],c1=a[ba0+1],d0=a[bb0],d1=a[bb0+1];
      if(this.uniformCells){
        const low=Math.min(a0,a1,b0,b1,c0,c1,d0,d1), high=Math.max(a0,a1,b0,b1,c0,c1,d0,d1);
        // Trilinear interpolation is a convex combination. Stay well clear of
        // zero and of overflow so alternate rounding cannot change a block.
        const scale=Math.max(1,Math.abs(low),Math.abs(high));
        const margin=1e-10*scale;
        if(scale<1e300&&(low>margin||high< -margin)){
          const solid=low>margin, y=iy*8;
          if(solid||y<64)for(let dx=0;dx<4;dx++)for(let dz=0;dz<4;dz++){
            const x=ix*4+dx,z=iz*4+dz,start=blockIndex(x,y,z);
            blocks.fill(solid?1:9,start,start+8);
            if(!solid&&y===56&&climate.temperature[x*16+z]<.5)blocks[start+7]=79;
          }
          continue;
        }
      }
      for(let dy=0;dy<8;dy++){
        const w=dy/8,y=iy*8+dy;
        const aa=mix(a0,a1,w),ab=mix(b0,b1,w),ba=mix(c0,c1,w),bb=mix(d0,d1,w);
        for(let dx=0;dx<4;dx++){
          const x=ix*4+dx, u=dx/4;
          const lo=mix(aa,ba,u),hi=mix(ab,bb,u);
          for(let dz=0;dz<4;dz++){
            const z=iz*4+dz;
            const solid=mix(lo,hi,dz/4)>0;
            blocks[blockIndex(x,y,z)]=solid?1:y<64?y===63&&climate.temperature[x*16+z]<.5?79:9:0;
          }
        }
      }
    }
    return blocks;
  }

  surface(cx:number,cz:number,climate=this.climate(cx,cz),blocks?:Uint8Array) {
    return drain(this.surfaceSteps(cx,cz,climate,blocks));
  }

  *surfaceSteps(cx:number,cz:number,climate=this.climate(cx,cz),blocks?:Uint8Array) {
    const ground=blocks??(yield* this.baseSteps(cx,cz,climate));
    yield;
    const wx=cx*16,wz=cz*16, shore=1/32;
    const sandNoise=this.beaches.grid(wx,wz,0,16,16,1,shore,shore,1);
    yield;
    const gravelNoise=this.beaches.grid(wx,109.0134,wz,16,1,16,shore,1,shore);
    yield;
    const soilNoise=this.soil.grid(wx,wz,0,16,16,1,shore*2,shore*2,shore*2);
    const rng=new JavaRandom(BigInt(cx)*341873128712n+BigInt(cz)*132897987541n);
    // Beta consumes column RNG z-first, unlike the byte order.
    for(let z=0;z<16;z++)for(let x=0;x<16;x++){
      if((x&3)===0)yield;
      const p=x*16+z;
      const sand=sandNoise[p]+rng.nextDouble()*.2>0;
      const gravel=gravelNoise[p]+rng.nextDouble()*.2>3;
      const thickness=Math.trunc(soilNoise[p]/3+3+rng.nextDouble()*.25);
      const t=Math.fround(Math.trunc(climate.temperature[p]*63)/63);
      const h=Math.fround(Math.trunc(climate.humidity[p]*63)/63);
      const desert=t>=Math.fround(.95)&&Math.fround(t*h)<Math.fround(.2);
      const biomeTop=desert?12:2, biomeFill=desert?12:3;
      let top=biomeTop, fill=biomeFill, remaining=-1;
      for(let y=127;y>=0;y--){
        const i=blockIndex(x,y,z);
        if(y<=rng.nextInt(5)){ground[i]=7;continue;}
        if(ground[i]===0){remaining=-1;continue;}
        if(ground[i]!==1)continue;
        if(remaining===-1){
          if(thickness<=0){top=0;fill=1;}
          else if(y>=60&&y<=65){
            top=biomeTop;fill=biomeFill;
            if(gravel){top=0;fill=13;}
            if(sand){top=12;fill=12;}
          }
          if(y<64&&top===0)top=9;
          remaining=thickness;
          ground[i]=y>=63?top:fill;
        } else if(remaining>0){
          remaining--;
          ground[i]=fill;
          if(remaining===0&&fill===12){remaining=rng.nextInt(4);fill=24;}
        }
      }
    }
    return ground;
  }
}
