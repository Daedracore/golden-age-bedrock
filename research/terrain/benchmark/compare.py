import numpy as np, scipy.ndimage as nd, json, re, pathlib
seeds = [1024, 12345, 24680, 8675309, -91721]

def read(mode, s):
    if mode == 'beta':
        return np.fromfile(str(s) + '.bin', 'uint8').reshape(128, 128, 128)
    a = np.zeros((128, 128, 128), 'uint8')
    rows = re.findall('SCAN (-?\\d+) (-?\\d+) ([0-9a-z.]+)', pathlib.Path(f'{mode}_{s}.log').read_text())
    assert len(rows) == 64 and len({(x, z) for x, z, _ in rows}) == 64
    for x, z, r in rows:
        x = int(x) + 64
        z = int(z) + 64
        v = np.array([int(i, 36) for i in r.split('.')])
        a[x:x + 16, z:z + 16] = np.repeat(v % 256, v // 256).reshape(16, 16, 128)
    return a

def stats(a):
    b = a[:, :, :48]
    air = a == 0
    h = 127 - np.isin(a, [1, 2, 3, 12, 13, 24])[:, :, ::-1].argmax(2)
    surface = np.take_along_axis(a, h[:, :, None], axis=2)[:, :, 0]
    coast = (h >= 62) & (h <= 65) & nd.binary_dilation(np.isin(a[:, :, 62], [8, 9]), iterations=5)
    ore = a == 56
    c, n = nd.label(ore, np.ones((3, 3, 3)))
    lava = np.isin(b, [10, 11])
    areas = np.bincount(nd.label(lava)[0].ravel())[1:]
    return {k: int(np.sum(a == v)) for k, v in zip('coal iron gold red lapis diamond spawner moss rail bricks frame hay modern geo'.split(), [16, 15, 14, 73, 21, 56, 52, 48, 66, 98, 120, 170, 201, 202])} | dict(clusters=n, exposed=int((ore & nd.binary_dilation(air)).sum()), high=int(ore[:, :, 16:].sum()), void=int((b == 0).sum()), lava=int(lava.sum()), pools=int((areas >= 20).sum()), shore=int(coast.sum()), sand=int((coast & (surface == 12)).sum()), gravel=int((coast & (surface == 13)).sum()), steep=int((np.abs(np.diff(h.astype(int), axis=0)) >= 3).sum()), lips=int((air[:, :, 65:110] & np.isin(a[:, :, 66:111], [1, 2, 3])).sum()), mean=float(h.mean()), sd=float(h.std()))
if __name__ == '__main__':
    import sys
    for m in sys.argv[1:]:
        data = [stats(read(m, s)) for s in seeds]
        print(m, {k: round(sum((v[k] for v in data)), 2) for k in data[0]})
        pathlib.Path(m + '.json').write_text(json.dumps(dict(zip(seeds, data)), indent=2) + '\n')
