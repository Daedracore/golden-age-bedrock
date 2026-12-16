"""Build two diagnostic templates with the same blank world metadata. Python 3.10+."""
from pathlib import Path
from uuid import UUID, uuid5
import json, zipfile
root=Path(__file__).resolve().parent
for label,base in [('Current',[1,26,70]),('Legacy',[1,17,0])]:
    name='Golden Age Probe '+label
    def uid(part):
        return str(uuid5(UUID('839e84ba-f88a-494d-91b6-46a83ea68e64'),name+part))
    def module(kind):
        return dict(type=kind,uuid=uid(kind),version=[1,0,0])
    def header(part):
        return dict(name=name,description='Diagnostic only',uuid=uid(part),version=[1,0,0])
    template=dict(format_version=2,header=dict(header('wt'),name='pack.name',description='pack.description',lock_template_options=False,allow_random_seed=True,base_game_version=base),modules=[module('world_template')])
    bp=dict(format_version=2,header=dict(header('bp'),min_engine_version=[1,26,70]),modules=[module('data'),dict(module('script'),entry='scripts/main.js',language='javascript')],dependencies=[dict(module_name='@minecraft/server',version='2.12.0')])
    file=root/('Probe-'+label+'.mctemplate')
    with zipfile.ZipFile(file,'w',zipfile.ZIP_DEFLATED) as z:
        for k,v in {'manifest.json':template,'behavior_packs/ga/manifest.json':bp,'world_behavior_packs.json':[dict(pack_id=uid('bp'),version=[1,0,0])],'texts/languages.json':['en_US']}.items():
            z.writestr(k,json.dumps(v))
        z.writestr('texts/en_US.lang','pack.name='+name+'\npack.description=Read-only seed and height test\n')
        z.writestr('levelname.txt',name)
        z.write(root/'level.dat','level.dat')
        z.write(root/'main.js','behavior_packs/ga/scripts/main.js')
    with zipfile.ZipFile(file) as z:
        assert z.testzip() is None and not any(p.startswith('db/') for p in z.namelist())
        assert json.loads(z.read('world_behavior_packs.json'))[0]['pack_id']==json.loads(z.read('behavior_packs/ga/manifest.json'))['header']['uuid']
        assert json.loads(z.read('manifest.json'))['header']['base_game_version']==base
