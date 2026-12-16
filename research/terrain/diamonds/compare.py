import json, re, pathlib, collections

def read(name):
    lines = re.findall('DIAM (-?\\d+) (-?\\d+) (\\[.*\\])', pathlib.Path(name + '.log').read_text())
    assert len(set(((x, z) for x, z, _ in lines))) == 64, name
    return [v for _, _, s in lines for v in json.loads(s)]

def routes(blocks, y):
    paths = set()
    for i, (x, h, z, *_) in enumerate(blocks):
        for axis, c in enumerate([x, z]):
            if y <= h <= y + 1:
                offsets = (-1, 0, 1)
            elif h == y - 1 or h == y + 2:
                offsets = (0,)
            else:
                continue
            for off in offsets:
                if -64 <= c + off < 64:
                    paths.add((axis, c + off))
    return len(paths)

def stats(b):
    return dict(total=len(b), deep=sum((i[3] for i in b)), air=sum((i[4] for i in b)), lava=sum((i[5] for i in b)), chunks=len({(x // 16, z // 16) for x, _, z, *_ in b}), levels=dict(sorted(collections.Counter((i[1] for i in b)).items())), hits=[routes(b, y) for y in range(1, 16)])
results = {}
for mode in ['diaPack', 'diaBase', 'diaEight']:
    results[mode] = {}
    for seed in [1024, 12345, 24680, 8675309, -91721]:
        results[mode][seed] = stats(read(f'{mode}_{seed}'))
        print(mode, seed, *list(results[mode][seed].values())[:5])
    print(sum((collections.Counter(s['levels']) for s in results[mode].values()), collections.Counter()))
    print([sum(i) for i in zip(*(s['hits'] for s in results[mode].values()))])
pathlib.Path('results.json').write_text(json.dumps(results, indent=2) + '\n')
