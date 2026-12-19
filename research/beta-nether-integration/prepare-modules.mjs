import {copyFileSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import ts from 'typescript';

const [, , destination] = process.argv;
if (!destination) throw Error('Supply a disposable Bedrock terrain module directory');
const directories = {
  'beta-nether-reference': ['nether-density', 'nether-caves'],
  'beta-nether-portal-persistence': ['portal-routing', 'portal-links', 'world-portal-store'],
};
for (const [directory, names] of Object.entries(directories)) for (const stem of names) {
  const original = readFileSync(new URL('../'+directory+'/'+stem+'.ts', import.meta.url), 'utf8');
  const rewritten = original.replaceAll('../../packs/BP/scripts/world/terrain/', './');
  const {outputText, diagnostics} = ts.transpileModule(rewritten, {
    fileName:stem+'.ts',
    reportDiagnostics:true,
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},
  });
  if (diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error))
    throw Error('Cannot transpile '+stem+' '+JSON.stringify(diagnostics));
  writeFileSync(join(destination,stem+'.js'),outputText);
}
copyFileSync(new URL('./nether-write.js',import.meta.url),join(destination,'nether-write.js'));
