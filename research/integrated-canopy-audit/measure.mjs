import {readFileSync} from 'node:fs';
import {BetaTerrain} from '../../packs/BP/scripts/world/terrain/terrain.ts';
import {BetaCaves} from '../../packs/BP/scripts/world/terrain/caves.ts';
import {BetaPopulation,oreRules,betaBiome} from '../../packs/BP/scripts/world/terrain/population.ts';

const oreIds=new Set(oreRules.map(r=>r.id));
const oreName={14:'gold',15:'iron',16:'coal',21:'lapis',56:'diamond',73:'redstone'};
for(const filename of process.argv.slice(2)){
  const bytes=readFileSync(filename);
  if(bytes.subarray(0,4).toString()!=='GRO1')throw Error('Invalid Java capture');
  const seed=bytes.readBigInt64BE(4),cx=bytes.readInt32BE(12),cz=bytes.readInt32BE(16),radius=bytes.readInt32BE(20);
  const n=(radius*2+1)*16, ox=(cx-radius)*16, oz=(cz-radius)*16;
  const java=bytes.subarray(24);
  if(java.length!==n*n*128)throw Error('Truncated Java capture');
  const rock=new BetaTerrain(seed,true,true),caves=new BetaCaves(seed,true),pop=new BetaPopulation(seed,rock,true,true);
  const golden=new Uint8Array(java.length),mask=golden.slice(),dry=new Uint8Array(n*n),plains=dry.slice();
  for(let x=0;x<n/16;x++)for(let z=0;z<n/16;z++){
    const ax=cx-radius+x,az=cz-radius+z, climate=rock.climate(ax,az), surface=rock.surface(ax,az,climate);
    const carved=caves.carve(ax,az,surface.slice());
    const final=pop.populate(ax,az,carved.slice());
    for(let i=0;i<16;i++)for(let j=0;j<16;j++){
      const at=((x*16+i)*n+z*16+j)*128,from=(i*16+j)*128;
      golden.set(final.subarray(from,from+128),at);
      let top=127;
      while(top>0&&surface[from+top]===0)top--;
      dry[at>>7]=Number(![9,10,79].includes(surface[from+top]));
      plains[at>>7]=Number(betaBiome(climate.temperature[i*16+j],climate.humidity[i*16+j])==='plains');
      for(let k=0;k<128;k++)if(carved[from+k]===0&&surface[from+k]!==0)mask[at+k]=1;
    }
  }
  const idx=(x,y,z)=>(x*n+z)*128+y;
  const xyz=i=>[Math.floor((i>>7)/n),(i&127),(i>>7)%n];
  const report=(blocks,findDiamonds)=>{
    const stats={};
    for(const id of oreIds)stats[id]={total:0,buried:0,open:0,cave:0,minY:128,maxY:0,depths:new Array(128).fill(0),groups:[]};
    const seen=new Uint8Array(blocks.length),diamonds=[];
    const neighbors=(x,y,z)=>{
      const a=[];
      if(x>0)a.push(idx(x-1,y,z));if(x<n-1)a.push(idx(x+1,y,z));
      if(z>0)a.push(idx(x,y,z-1));if(z<n-1)a.push(idx(x,y,z+1));
      if(y>0)a.push(idx(x,y-1,z));if(y<127)a.push(idx(x,y+1,z));
      return a;
    };
    // The discarded perimeter protects the exposure metric and leaves out
    // veins truncated by the edge of the measured volume.
    const interior=(x,z)=>x>=16&&z>=16&&x<n-16&&z<n-16;
    for(let x=16;x<n-16;x++)for(let z=16;z<n-16;z++)for(let y=1;y<128;y++){
      const i=idx(x,y,z),id=blocks[i];
      if(!oreIds.has(id))continue;
      const s=stats[id],near=neighbors(x,y,z),air=near.filter(j=>blocks[j]===0);
      const cave=air.filter(j=>mask[j]);
      s.total++;s.depths[y]++;s.minY=Math.min(s.minY,y);s.maxY=Math.max(s.maxY,y);
      if(!air.length)s.buried++;
      else if(cave.length)s.cave++;
      else s.open++;
      if(findDiamonds&&id===56&&!near.some(k=>[10,11].includes(blocks[k]))) {
        const coord=[x+ox,y,z+oz];
        const safe=cave.map(xyz).find(([a,b,c])=>b>=2 && blocks[idx(a,b+1,c)]===0 &&
          blocks[idx(a,b-1,c)]!==0 && ![8,9,10,11].includes(blocks[idx(a,b-1,c)]));
        if(safe)diamonds.push({coord,standing:[safe[0]+ox,safe[1],safe[2]+oz],
          distance:Math.hypot(coord[0]-8.5,coord[1]-77,coord[2]-14.5)});
      }
      if(seen[i])continue;
      let edge=false;
      const queue=[i];
      seen[i]=1;
      for(let q=0;q<queue.length;q++){
        const [a,b,c]=xyz(queue[q]);
        if(!interior(a,c))edge=true;
        for(const j of neighbors(a,b,c))if(!seen[j]&&blocks[j]===id){seen[j]=1;queue.push(j);}
      }
      if(!edge)s.groups.push(queue.length);
    }
    const compiled={};
    for(const [id,v] of Object.entries(stats)){
      const {depths,groups,...s}=v;
      groups.sort((a,b)=>a-b);
      compiled[oreName[id]]={...s,medianY:depths.findIndex((_,i)=>depths.slice(0,i+1).reduce((a,b)=>a+b,0)>=s.total/2),
        depths,groups:groups.length,p50:groups[Math.floor((groups.length-1)*.5)],p90:groups[Math.floor((groups.length-1)*.9)]};
    }
    return {ores:compiled,diamonds:diamonds.sort((a,b)=>a.distance-b.distance).slice(0,8)};
  };
  // Canopy is a proxy, not eye-level visibility. Both versions use the same
  // pre-population dry-land mask and common Beta climate class for comparison.
  const canopy=(blocks,leafIds)=>{
    const leaf=new Uint8Array(n*n), q=new Int32Array(n*n), distance=leaf.slice();
    distance.fill(255);
    const leafSet=new Set(leafIds);
    let tail=0;
    for(let i=0;i<n*n;i++){
      for(let y=127;y>=0;y--)if(leafSet.has(blocks[i*128+y])){
        leaf[i]=1;distance[i]=0;q[tail++]=i;break;
      }
    }
    const adj=(i,visit)=>{
      if(i>=n)visit(i-n);if(i+n<n*n)visit(i+n);
      if(i%n>0)visit(i-1);if(i%n<n-1)visit(i+1);
    };
    for(let head=0;head<tail;head++){
      const i=q[head],d=distance[i]+1;
      if(d>6)continue;
      adj(i,j=>{if(distance[j]>d){distance[j]=d;q[tail++]=j;}});
    }
    const inCrop=i=>i%n>=16&&i%n<n-16&&Math.floor(i/n)>=16&&Math.floor(i/n)<n-16;
    const seen=leaf.slice();seen.fill(0);
    const areas=[];
    let dryCount=0,plainsCount=0,canopyCount=0,plainsCanopy=0,open=0,plainsOpen=0;
    for(let i=0;i<n*n;i++)if(inCrop(i)&&dry[i]){
      dryCount++;canopyCount+=leaf[i];open+=Number(distance[i]>6);
      if(plains[i]){plainsCount++;plainsCanopy+=leaf[i];plainsOpen+=Number(distance[i]>6);}
      if(distance[i]<=6||seen[i])continue;
      let size=1;seen[i]=1;q[0]=i;
      for(let j=0;j<size;j++)adj(q[j],k=>{
        if(!seen[k]&&dry[k]&&distance[k]>6&&inCrop(k)){seen[k]=1;q[size++]=k;}
      });
      areas.push(size);
    }
    areas.sort((a,b)=>b-a);
    return {dry:dryCount,plains:plainsCount,canopy:canopyCount,plainsCanopy,open,plainsOpen,
      openPatchSizes:areas.slice(0,5),openPatchesAtLeast1024:areas.filter(a=>a>=1024).length};
  };
  console.log(JSON.stringify({seed:String(seed),sampleChunks:(radius*2-1)**2,java:report(java,false),goldenrock:report(golden,true),canopy:{java:canopy(java,[18]),goldenrock:canopy(golden,[18,131,133])}}));
}
