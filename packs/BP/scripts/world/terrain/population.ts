import {JavaRandom} from './java-random.js';
import {BetaTerrain,blockIndex} from './terrain.js';
import {mix} from './noise.js';
import {SURFACE_Y} from './stream-policy.js';
import { spruceProfile, type SpruceProfile } from './spruce.js';

export function betaBiome(temperature:number, humidity:number) {
  const t=Math.fround(Math.trunc(temperature*63)/63);
  const rain=Math.fround(t*Math.fround(Math.trunc(humidity*63)/63));
  if(t<Math.fround(.1))return 'tundra';
  if(rain<Math.fround(.2))return t<.5?'tundra':t<Math.fround(.95)?'savanna':'desert';
  if(rain>.5&&t<Math.fround(.7))return 'swampland';
  if(t<.5)return 'taiga';
  if(t<Math.fround(.97))return rain<Math.fround(.35)?'shrubland':'forest';
  return rain<Math.fround(.45)?'plains':rain<Math.fround(.9)?'seasonal forest':'rainforest';
}

export function betaTreePlantingRate(biome: ReturnType<typeof betaBiome>): number {
  // Plains, desert and tundra did not do their own tree pass in Beta 1.7.3.
  if(biome==='forest')return 62;
  if(biome==='taiga')return 48;
  if(biome==='rainforest')return 83;
  if(biome==='seasonal forest')return 49;
  if(biome==='swampland')return 34;
  if(biome==='shrubland')return 9;
  return 0;
}

export const oreRules=[
  {id:16,attempts:20,size:16,height:128},
  {id:15,attempts:20,size:8,height:64},
  {id:14,attempts:2,size:8,height:32},
  {id:73,attempts:8,size:7,height:16},
  {id:56,attempts:1,size:7,height:16},
  {id:21,attempts:1,size:6,height:0},
] as const;
export const trees={oak:[17,18],birch:[130,131],spruce:[132,133]} as const;
type Species=keyof typeof trees;
type Tree={x:number,y:number,z:number,height:number,species:Species,pattern:number,spruce?:SpruceProfile};
type Vein={id:number,x:number,y:number,z:number,size:number,theta:number,dy1:number,dy2:number,shape:number[]};
type Source={pockets:Vein[],ores:Vein[],stoneVariants:Vein[],trees:Tree[]};
const chunk=(v:number)=>Math.floor(v/16);
const field=(x:number,y:number,z:number)=>(x*5+z)*17+y;
const local=(v:number)=>v-chunk(v)*16;
const hash=(x:number,y:number,z:number,seed:number)=>(Math.imul(x+seed,374761393)^Math.imul(y,668265263)^Math.imul(z,1274126177))>>>0;

function top(fieldData:Float64Array,x:number,z:number){
  const ix=x>>2,iz=z>>2,u=(x&3)/4,v=(z&3)/4;
  const edge=(y:number)=>mix(
    mix(fieldData[field(ix,y,iz)],fieldData[field(ix+1,y,iz)],u),
    mix(fieldData[field(ix,y,iz+1)],fieldData[field(ix+1,y,iz+1)],u),v);
  let hi=edge(16);
  for(let cell=15;cell>=8;cell--){
    const lo=edge(cell);
    if(Math.max(hi,lo)>0)for(let step=7;step>=0;step--)
      if(mix(lo,hi,step/8)>0)return cell*8+step;
    hi=lo;
  }
  return 63;
}

const veinSizes=new Map<number,Float64Array>();
function veinSines(size:number){
  let data=veinSizes.get(size);
  if(!data){
    data=Float64Array.from({length:size+1},(_,i)=>Math.sin(Math.PI*(i/size))+1);
    veinSizes.set(size,data);
  }
  return data;
}
export class BetaPopulation {
  private seed:bigint;
  private terrain:BetaTerrain;
  private addStoneVariants:boolean;
  private readonly fastVeins:boolean;
  private readonly slicedSources:boolean;
  private readonly cacheVeinGeometry:boolean;
  private readonly veinGeometry=new WeakMap<Vein,Float64Array>();
  private readonly zSquares=new Float64Array(16);
  private gridded=new Map<string,{climate:ReturnType<BetaTerrain['climate']>,field?:Float64Array}>();
  private sources=new Map<string,Source>();

  constructor(seed:bigint,terrain=new BetaTerrain(seed),addStoneVariants=true,fastVeins=false,slicedSources=false,cacheVeinGeometry=false){
    this.seed=seed;this.terrain=terrain;this.addStoneVariants=addStoneVariants;this.fastVeins=fastVeins;this.slicedSources=slicedSources;this.cacheVeinGeometry=cacheVeinGeometry;
  }

  private grid(cx:number,cz:number){
    const key=cx+','+cz;
    let grid=this.gridded.get(key);
    if(!grid){
      grid={climate:this.terrain.climate(cx,cz)};
      this.gridded.set(key,grid);
      if(this.gridded.size>128)this.gridded.delete(this.gridded.keys().next().value!);
    }
    return grid;
  }

  private rng(x:number,z:number,channel:bigint){
    return new JavaRandom(this.seed^(BigInt(x)*341873128712n+BigInt(z)*132897987541n)^channel);
  }

  private *boundedDensity(cx:number,cz:number,climate:ReturnType<BetaTerrain['climate']>){
    const work=this.terrain.densitySteps(cx,cz,climate);
    let started=Date.now();
    for(;;){
      const part=work.next();
      if(part.done)return part.value;
      if(Date.now()-started>=4){yield;started=Date.now();}
    }
  }

  private *sourceSteps(cx:number,cz:number):Generator<void,Source> {
    const key=cx+','+cz;
    const prior=this.sources.get(key);
    if(prior)return prior;
    const ores:Vein[]=[],pockets:Vein[]=[],stoneVariants:Vein[]=[],grove:Tree[]=[];
    const ox=cx*16,oz=cz*16;
    // Isolate streams from population features we do not implement yet so
    const o=this.rng(cx,cz,0x726f636b6e6f6973n);
    const p=this.rng(cx,cz,0x6469727470617463n);
    const vein=(random:JavaRandom,id:number,size:number,height:number):Vein=>{
      const x=ox+8+random.nextInt(16);
      const y=height?random.nextInt(height):random.nextInt(16)+random.nextInt(16);
      const z=oz+8+random.nextInt(16),theta=random.nextDouble()*Math.PI;
      // Original Beta's vein endpoints start 2–4 blocks above the attempted
      const dy1=random.nextInt(3)+2,dy2=random.nextInt(3)+2;
      const shape=Array.from({length:size+1},()=>random.nextDouble());
      return {id,size,x,y,z,theta,dy1,dy2,shape};
    };
    for(let n=0;n<20;n++)pockets.push(vein(p,3,32,128));
    for(let n=0;n<10;n++)pockets.push(vein(p,13,32,128));
    for(const rule of oreRules)for(let n=0;n<rule.attempts;n++)ores.push(vein(o,rule.id,rule.size,rule.height));
    if(this.slicedSources)yield;

    const rock=this.rng(cx,cz,0x73746f6e65737761n);
    if(this.addStoneVariants)for(const id of [134,135])for(let n=0;n<2;n++){
      const v=vein(rock,id,18,52);
      v.y+=8;
      stoneVariants.push(v);
    }
    const rng=this.rng(cx,cz,0x6272616e63686573n);
    const cluster=rng.nextInt(5);
    candidate: for(let i=0;i<11;i++){
      const x=ox+8+rng.nextInt(16),z=oz+8+rng.nextInt(16);
      const tcx=chunk(x),tcz=chunk(z),lx=local(x),lz=local(z);
      const climate=this.grid(tcx,tcz).climate,p=lx*16+lz;
      const biome=betaBiome(climate.temperature[p],climate.humidity[p]);
      const roll=rng.nextInt(100),choice=rng.nextInt(100),stretch=rng.nextInt(3),pattern=rng.nextInt();
      const rate=betaTreePlantingRate(biome);
      if(!rate||roll>=rate+(rate>10?cluster*5-10:0))continue;
      for(const tree of grove)if(Math.abs(tree.x-x)<=2&&Math.abs(tree.z-z)<=2)continue candidate;
      const grid=this.grid(tcx,tcz);
      if(!grid.field)grid.field=this.slicedSources
        ?yield* this.boundedDensity(tcx,tcz,grid.climate)
        :this.terrain.densityFieldForPopulation(tcx,tcz,grid.climate);
      const data=grid.field;
      const y=top(data,lx,lz)+1;
      if(y<65||y>=120)continue;
      const species:Species=biome==='taiga'?'spruce':biome==='forest'&&choice<20?'birch':'oak';
      const spruce=species==='spruce'?spruceProfile(new JavaRandom(BigInt(pattern))):undefined;
      const height=spruce?.height??((species==='birch'?5:choice>=90?6:4)+stretch);
      if(y+height>=128)continue;
      grove.push({x,y,z,species,height,pattern,spruce});
    }

    const src={pockets,ores,stoneVariants,trees:grove};
    this.sources.set(key,src);
    if(this.sources.size>128)this.sources.delete(this.sources.keys().next().value!);
    return src;
  }

  populate(cx:number,cz:number,blocks:Uint8Array){
    const job=this.steps(cx,cz,blocks);
    for(let n=job.next();;n=job.next())if(n.done)return n.value;
  }

  *steps(cx:number,cz:number,blocks:Uint8Array,from=0,to=128){
    if((from!==0&&from!==SURFACE_Y)||(to!==SURFACE_Y&&to!==128)||from>=to)throw new RangeError('Invalid population band');
    const x0=cx*16,z0=cz*16;
    // Origin positions are offset +8 and no feature radius can reach behind
    const neighboring:Source[]=[];
    for(let x=cx-1;x<=cx;x++)for(let z=cz-1;z<=cz;z++){
      neighboring.push(yield* this.sourceSteps(x,z));
      yield;
    }
    const intersects=(v:Vein)=>{
      const reach=8+3*v.size/16;
      const radius=.5+v.size/16;
      return (from===0&&to===128||v.y+5+radius>=from&&v.y+1-radius<to)&&
        Math.abs(v.x-(x0+7.5))<reach&&Math.abs(v.z-(z0+7.5))<reach;
    };
    for(const src of neighboring)for(let i=0;i<src.pockets.length;i++){
      const v=src.pockets[i];
      if(intersects(v))this.applyVein(v,x0,z0,blocks,from,to);
      if((i&7)===7)yield;
    }
    for(const src of neighboring){
      for(let i=0;i<src.ores.length;i++){
        const v=src.ores[i];
        if(intersects(v))this.applyVein(v,x0,z0,blocks,from,to);
        if((i&7)===7)yield;
      }
      for(const tree of src.trees)this.applyTree(tree,x0,z0,blocks,from,to);
      yield;
    }
    for(const src of neighboring){
      for(const v of src.stoneVariants)if(intersects(v))this.applyVein(v,x0,z0,blocks,from,to);
      yield;
    }
    return blocks;
  }

  private applyVein(v:Vein,x0:number,z0:number,blocks:Uint8Array,from:number,to:number){
    if(this.fastVeins){this.applyVeinRows(v,x0,z0,blocks,from,to);return;}
    const wx=Math.sin(v.theta)*v.size/8,wz=Math.cos(v.theta)*v.size/8;
    for(let i=0;i<=v.size;i++){
      const f=i/v.size,x=v.x+mix(wx,-wx,f),y=v.y+mix(v.dy1,v.dy2,f),z=v.z+mix(wz,-wz,f);
      const r=(1+(Math.sin(Math.PI*f)+1)*v.shape[i]*v.size/16)/2;
      for(let a=Math.max(x0,Math.floor(x-r));a<=Math.min(x0+15,Math.floor(x+r));a++){
        const dx=((a+.5-x)/r)**2;
        for(let b=Math.max(1,from,Math.floor(y-r));b<=Math.min(127,to-1,Math.floor(y+r));b++){
          const dxy=dx+((b+.5-y)/r)**2;
          if(dxy>=1)continue;
          for(let c=Math.max(z0,Math.floor(z-r));c<=Math.min(z0+15,Math.floor(z+r));c++){
            const p=blockIndex(a-x0,b,c-z0);
            if(blocks[p]===1&&dxy+((c+.5-z)/r)**2<1)blocks[p]=v.id;
          }
        }
      }
    }
  }

  private geometry(v:Vein){
    const cached=this.veinGeometry.get(v);
    if(cached)return cached;
    const geometry=new Float64Array((v.size+1)*4+4);
    const wx=Math.sin(v.theta)*v.size/8,wz=Math.cos(v.theta)*v.size/8,sine=veinSines(v.size);
    let xMin=Infinity,xMax=-Infinity,zMin=Infinity,zMax=-Infinity;
    for(let i=0;i<=v.size;i++){
      const f=i/v.size,x=v.x+mix(wx,-wx,f),y=v.y+mix(v.dy1,v.dy2,f),z=v.z+mix(wz,-wz,f);
      const r=(1+sine[i]*v.shape[i]*v.size/16)/2, j=i*4+4;
      geometry[j]=x;geometry[j+1]=y;geometry[j+2]=z;geometry[j+3]=r;
      xMin=Math.min(xMin,Math.floor(x-r));xMax=Math.max(xMax,Math.floor(x+r));
      zMin=Math.min(zMin,Math.floor(z-r));zMax=Math.max(zMax,Math.floor(z+r));
    }
    geometry[0]=xMin;geometry[1]=xMax;geometry[2]=zMin;geometry[3]=zMax;
    this.veinGeometry.set(v,geometry);
    return geometry;
  }

  private applyVeinRows(v:Vein,x0:number,z0:number,blocks:Uint8Array,from:number,to:number){
    const geometry=this.cacheVeinGeometry?this.geometry(v):undefined;
    if(geometry&&(geometry[0]>x0+15||geometry[1]<x0||geometry[2]>z0+15||geometry[3]<z0))return;
    const wx=geometry?0:Math.sin(v.theta)*v.size/8,wz=geometry?0:Math.cos(v.theta)*v.size/8;
    const sine=veinSines(v.size),zSquares=this.zSquares;
    for(let i=0;i<=v.size;i++){
      const f=i/v.size,j=i*4+4;
      const x=geometry?geometry[j]:v.x+mix(wx,-wx,f);
      const y=geometry?geometry[j+1]:v.y+mix(v.dy1,v.dy2,f);
      const z=geometry?geometry[j+2]:v.z+mix(wz,-wz,f);
      const r=geometry?geometry[j+3]:(1+sine[i]*v.shape[i]*v.size/16)/2;
      const xa=Math.max(x0,Math.floor(x-r)),xb=Math.min(x0+15,Math.floor(x+r));
      const za=Math.max(z0,Math.floor(z-r)),zb=Math.min(z0+15,Math.floor(z+r));
      const ya=Math.max(1,from,Math.floor(y-r)),yb=Math.min(127,to-1,Math.floor(y+r));
      if(xa>xb||za>zb||ya>yb)continue;
      for(let c=za;c<=zb;c++)zSquares[c-za]=((c+.5-z)/r)**2;
      for(let a=xa;a<=xb;a++){
        const dx=((a+.5-x)/r)**2;
        if(dx>=1)continue;
        for(let b=ya;b<=yb;b++){
          const dxy=dx+((b+.5-y)/r)**2;
          if(dxy>=1)continue;
          for(let c=za;c<=zb;c++){
            const p=blockIndex(a-x0,b,c-z0);
            if(blocks[p]===1&&dxy+zSquares[c-za]<1)blocks[p]=v.id;
          }
        }
      }
    }
  }

  private applyTree(t:Tree,x0:number,z0:number,blocks:Uint8Array,from:number,to:number){
    const reach=t.spruce?.radius??3;
    if(to<=t.y-6||from>t.y+t.height||t.x+reach<x0||t.x-reach>x0+15||t.z+reach<z0||t.z-reach>z0+15)return;
    const [log,leaves]=trees[t.species];
    const bounds=(x:number,z:number)=>x>=x0&&x<x0+16&&z>=z0&&z<z0+16;
    const apex=t.y+t.height;
    const leafStart=t.spruce?apex-t.spruce.layers.length+1:apex-3;
    for(let y=leafStart;y<=apex;y++){
      const above=apex-y;
      const radius=t.spruce?t.spruce.layers[above]:above<=1?1:2;
      for(let x=t.x-radius;x<=t.x+radius;x++)for(let z=t.z-radius;z<=t.z+radius;z++){
        if(!bounds(x,z))continue;
        if(radius>0&&Math.abs(x-t.x)===radius&&Math.abs(z-t.z)===radius&&(t.spruce!==undefined||above===0||hash(x,y,z,t.pattern)%3===0))continue;
        const i=blockIndex(x-x0,y,z-z0);
        if(blocks[i]===0)blocks[i]=leaves;
      }
    }
    if(bounds(t.x,t.z)){
      // A surface cave can lower a column below its coarse density surface.
      let rootY=t.y-1;
      const rootCell=(y:number)=>blockIndex(t.x-x0,y,t.z-z0);
      while(rootY>t.y-6 && [0,18,131,133].includes(blocks[rootCell(rootY)]))rootY--;
      if(blocks[rootCell(rootY)]===2)blocks[rootCell(rootY)]=3;
      const trunkStart=[0,9,10,18,131,133].includes(blocks[rootCell(rootY)])?t.y:rootY+1;
      const trunkTop=t.spruce?t.y+t.spruce.trunk:apex;
      for(let y=trunkStart;y<trunkTop;y++){
        const i=blockIndex(t.x-x0,y,t.z-z0);
        if([0,18,131,133].includes(blocks[i]))blocks[i]=log;
      }
    }
  }
}
