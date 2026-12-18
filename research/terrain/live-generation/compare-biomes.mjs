import {readFileSync} from 'node:fs';
import {betaBiome} from './core/population.ts';
const rows=readFileSync(process.argv[2],'utf8').split(/\r?\n/).filter(r=>r.startsWith('GRBIOME '));
let mismatches=0;
for(const row of rows){
  const [_,t,h,...biome]=row.split(' ');
  if(betaBiome(Number(t),Number(h))!==biome.join(' '))mismatches++;
}
console.log({samples:rows.length,mismatches});
if(mismatches||rows.length!==4096)process.exitCode=1;
