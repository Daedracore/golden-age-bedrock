"""Package only the generated behavior pack, never the Java oracle or fixtures."""
import pathlib
import sys
import zipfile

build, output = (pathlib.Path(p) for p in sys.argv[1:])
files = ['manifest.json', 'dimensions/beta_live.json'] + [
    'scripts/' + item + '.js' for item in [
        'main', 'java-random', 'noise', 'terrain', 'caves', 'volumes', 'chunk-state'
    ]
]
if sorted(p.relative_to(build).as_posix() for p in build.rglob('*') if p.is_file()) != sorted(files):
    raise SystemExit('Unexpected build contents')
with zipfile.ZipFile(output, 'x') as archive:
    for name in sorted(files):
        info = zipfile.ZipInfo(name)
        archive.writestr(info, (build / name).read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
with zipfile.ZipFile(output) as archive:
    assert archive.testzip() is None
    assert all(archive.read(name) == (build/name).read_bytes() for name in files)
