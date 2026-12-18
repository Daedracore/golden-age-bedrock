import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
const out=process.argv[2];
if(!out)throw Error('Supply a new empty resource pack directory');
mkdirSync(out);
mkdirSync(path.join(out,'fogs'));
const save=(rel,obj)=>writeFileSync(path.join(out,rel),JSON.stringify(obj,null,2)+'\n');
save('manifest.json',{format_version:2,header:{name:'Goldenrock Horizon Fog',description:'Distance fog for the generated Beta dimension.',
  uuid:'88293f06-0bb3-4bce-9aac-ed4f58fd9b57',version:[0,5,1],min_engine_version:[1,26,70]},
  modules:[{type:'resources',uuid:'0b7bb443-ea12-485a-932f-da6532b98250',version:[0,5,1]}]});
for(const [name,start,end] of [['beta_steady',0.25,0.95]])
  save('fogs/'+name+'.json',{format_version:'1.16.100','minecraft:fog_settings':{
    description:{identifier:'goldenrock:'+name},distance:{air:{
      fog_start:start,fog_end:end,fog_color:'#BAC9DA',render_distance_type:'render'
    }}
  }});
