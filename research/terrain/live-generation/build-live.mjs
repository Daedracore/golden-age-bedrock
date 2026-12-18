import {mkdirSync,readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import path from 'node:path';
import {stripTypeScriptTypes} from 'node:module';

const out=process.argv[2];
if(!out)throw Error('Supply a new empty build directory');
mkdirSync(out);
for(const name of ['scripts','dimensions'])mkdirSync(path.join(out,name));
const header={name:'Goldenrock Gargamel Horizon',description:'Experimental live Beta terrain for new disposable worlds only.',
  min_engine_version:[1,26,70],uuid:'2a70de22-2dd2-44b4-8c2a-c9b8d12202e2',version:[0,5,1]};
const manifest={format_version:2,header,modules:[
  {type:'data',uuid:'0307ce19-3482-485e-a68b-8f72bdb0172d',version:[0,5,1]},
  {type:'script',language:'javascript',entry:'scripts/main.js',uuid:'15c35ab1-64e2-41cd-96da-4bdcba36ccc9',version:[0,5,1]}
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
  ['core/noise.ts','noise.js'],['core/terrain.ts','terrain.js'],['core/caves.ts','caves.js'],['core/population.ts','population.js']
]){
  const transformed=stripTypeScriptTypes(readFileSync(new URL(input,import.meta.url),'utf8'),{mode:'transform'})
    .replace(/from ['"](?:\.\.\/\.\.\/java-parity\/)?(?:\.\/)?([\w-]+)\.ts['"]/g,"from './$1.js'");
  writeFileSync(path.join(out,'scripts',output),transformed);
}
for(const [input,output] of [['volumes.mjs','volumes.js'],['core/chunk-state.mjs','chunk-state.js'],['runtime.js','main.js']])
  copyFileSync(new URL(input,import.meta.url),path.join(out,'scripts',output));
