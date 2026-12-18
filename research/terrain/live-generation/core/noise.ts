import {JavaRandom} from '../../java-parity/java-random.ts';

const fade=(v:number)=>v*v*v*(v*(v*6-15)+10);
export const mix=(a:number,b:number,t:number)=>a+t*(b-a);
function gradient(hash:number,x:number,y:number,z:number) {
  const h=hash&15;
  const u=h<8?x:y;
  const v=h<4?y:h===12||h===14?x:z;
  return (h&1?-u:u)+(h&2?-v:v);
}

class Permutation {
  x:number;
  y:number;
  z:number;
  p:Uint16Array;
  constructor(rng:JavaRandom) {
    this.x=rng.nextDouble()*256;
    this.y=rng.nextDouble()*256;
    this.z=rng.nextDouble()*256;
    this.p=new Uint16Array(512);
    const p=this.p;
    for(let i=0;i<256;i++)p[i]=i;
    for(let i=0;i<256;i++){
      const j=i+rng.nextInt(256-i), v=p[j];
      p[j]=p[i];p[i]=v;p[i+256]=v;
    }
  }
}

class Improved extends Permutation {
  accumulate(out:Float64Array,x:number,y:number,z:number,nx:number,ny:number,nz:number,
             dx:number,dy:number,dz:number, amplitude:number) {
    const p=this.p;
    let i=0;
    for(let ix=0;ix<nx;ix++){
      const xx=(x+ix)*dx+this.x, fx=Math.floor(xx), X=fx&255, x0=xx-fx, tx=fade(x0);
      for(let iz=0;iz<nz;iz++){
        const zz=(z+iz)*dz+this.z, fz=Math.floor(zz), Z=fz&255, z0=zz-fz, tz=fade(z0);
        if(ny===1){
          const a=p[p[X]]+Z, b=p[p[X+1]]+Z;
          const lo=mix(gradient(p[a],x0,0,z0),gradient(p[b],x0-1,0,z0),tx);
          const hi=mix(gradient(p[a+1],x0,0,z0-1),gradient(p[b+1],x0-1,0,z0-1),tx);
          out[i++]+=mix(lo,hi,tz)*amplitude;
          continue;
        }
        let previous=-1, z00=0,z10=0,z01=0,z11=0;
        for(let iy=0;iy<ny;iy++){
          const yy=(y+iy)*dy+this.y, fy=Math.floor(yy), Y=fy&255, y0=yy-fy, ty=fade(y0);
          // The classic bulk sampler only recalculates gradient pairs at a new
          // integer Y lattice row. Recomputing at every Y is not equivalent.
          if(iy===0||Y!==previous){
            previous=Y;
            const a=p[X]+Y,b=p[X+1]+Y;
            const aa=p[a]+Z,ab=p[a+1]+Z,ba=p[b]+Z,bb=p[b+1]+Z;
            z00=mix(gradient(p[aa],x0,y0,z0),gradient(p[ba],x0-1,y0,z0),tx);
            z10=mix(gradient(p[ab],x0,y0-1,z0),gradient(p[bb],x0-1,y0-1,z0),tx);
            z01=mix(gradient(p[aa+1],x0,y0,z0-1),gradient(p[ba+1],x0-1,y0,z0-1),tx);
            z11=mix(gradient(p[ab+1],x0,y0-1,z0-1),gradient(p[bb+1],x0-1,y0-1,z0-1),tx);
          }
          out[i++]+=mix(mix(z00,z10,ty),mix(z01,z11,ty),tz)*amplitude;
        }
      }
    }
  }
}

export class PerlinOctaves {
  layers:Improved[];
  constructor(rng:JavaRandom,n:number){
    this.layers=Array.from({length:n},()=>new Improved(rng));
  }
  grid(x:number,y:number,z:number,nx:number,ny:number,nz:number,dx:number,dy:number,dz:number){
    const result=new Float64Array(nx*ny*nz);
    let scale=1;
    for(const layer of this.layers){
      layer.accumulate(result,x,y,z,nx,ny,nz,dx*scale,dy*scale,dz*scale,1/scale);
      scale/=2;
    }
    return result;
  }
}

const gradients=[[1,1],[-1,1],[1,-1],[-1,-1],[1,0],[-1,0],[1,0],[-1,0],[0,1],[0,-1],[0,1],[0,-1]];
const skew=(Math.sqrt(3)-1)/2;
const unskew=(3-Math.sqrt(3))/6;
const simplexFloor=(v:number)=>v>0?Math.trunc(v):Math.trunc(v)-1;

class Simplex extends Permutation {
  sample(x:number,z:number){
    const s=(x+z)*skew;
    const i=simplexFloor(x+s),j=simplexFloor(z+s);
    const un=(i+j)*unskew;
    const a=x-(i-un),b=z-(j-un);
    const e=a>b?1:0,f=a>b?0:1;
    const p=this.p, ii=i&255,jj=j&255;
    function corner(xx:number,zz:number,h:number){
      let t=0.5-xx*xx-zz*zz;
      if(t<0) return 0;
      t*=t;
      const g=gradients[h%12];
      return t*t*(g[0]*xx+g[1]*zz);
    }
    return 70*(corner(a,b,p[ii+p[jj]])+
      corner(a-e+unskew,b-f+unskew,p[ii+e+p[jj+f]])+
      corner(a-1+2*unskew,b-1+2*unskew,p[ii+1+p[jj+1]]));
  }
}

export class ClimateOctaves {
  layers:Simplex[];
  constructor(seed:bigint,n:number){
    const rng=new JavaRandom(seed);
    this.layers=Array.from({length:n},()=>new Simplex(rng));
  }
  grid(x:number,z:number,n:number,step:number,lacunarity:number) {
    const out=new Float64Array(n*n);
    let frequency=1, attenuation=1;
    for(const octave of this.layers){
      const factor=step/1.5*frequency, amplitude=0.55/attenuation;
      for(let dx=0;dx<n;dx++) for(let dz=0;dz<n;dz++)
        out[dx*n+dz]+=octave.sample((x+dx)*factor+octave.x,(z+dz)*factor+octave.y)*amplitude;
      frequency*=lacunarity;
      attenuation/=2;
    }
    return out;
  }
}
