import {copyFileSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import ts from 'typescript';

const [, , destination] = process.argv;
if (!destination) throw Error('Supply a disposable Bedrock terrain module directory');
for (const stem of ['nether-density', 'nether-caves']) {
  const original = readFileSync(new URL('../beta-nether-reference/'+stem+'.ts', import.meta.url), 'utf8');
  const rewritten = original.replaceAll('../../packs/BP/scripts/world/terrain/', './');
  if (rewritten === original) throw Error('Research import path changed in '+stem);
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
