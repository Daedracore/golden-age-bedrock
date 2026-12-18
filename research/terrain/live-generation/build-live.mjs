import {mkdirSync,readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import path from 'node:path';
import {stripTypeScriptTypes} from 'node:module';

const out=process.argv[2];
if(!out)throw Error('Supply a new empty build directory');
mkdirSync(out);
for(const name of ['scripts','dimensions'])mkdirSync(path.join(out,name));
const header={name:'Goldenrock Live Terrain Prototype',description:'Experimental live Beta terrain for new disposable worlds only.',
  min_engine_version:[1,26,70],uuid:'ae93bf43-cac6-4c52-a19d-38a202759177',version:[0,2,0]};
const manifest={format_version:2,header,modules:[
  {type:'data',uuid:'e4d61dba-28d0-48ab-b0a6-c1fee625c163',version:[0,2,0]},
  {type:'script',language:'javascript',entry:'scripts/main.js',uuid:'482e5940-3164-4173-82c6-c49419d8e9a0',version:[0,2,0]}
],dependencies:[{module_name:'@minecraft/server',version:'2.11.0'}]};
const dimension={format_version:'1.26.50','minecraft:dimension':{description:{identifier:'goldenrock:beta_live'},components:{
  'minecraft:generation':{generator_type:'void'},
  'minecraft:dimension_height':{min_y:0,height_range:128},
  'minecraft:default_biome':{biome:'minecraft:plains'}
}}};
const save=(name,obj)=>writeFileSync(path.join(out,name),JSON.stringify(obj,null,2)+'\n');
save('manifest.json',manifest);save('dimensions/beta_live.json',dimension);
for(const [input,output] of [
  ['../java-parity/java-random.ts','java-random.js'],
  ['core/noise.ts','noise.js'],['core/terrain.ts','terrain.js'],['core/caves.ts','caves.js']
]){
  const transformed=stripTypeScriptTypes(readFileSync(new URL(input,import.meta.url),'utf8'),{mode:'transform'})
    .replace(/from ['"](?:\.\.\/\.\.\/java-parity\/)?(?:\.\/)?([\w-]+)\.ts['"]/g,"from './$1.js'");
  writeFileSync(path.join(out,'scripts',output),transformed);
}
for(const [input,output] of [['volumes.mjs','volumes.js'],['core/chunk-state.mjs','chunk-state.js'],['runtime.js','main.js']])
  copyFileSync(new URL(input,import.meta.url),path.join(out,'scripts',output));
