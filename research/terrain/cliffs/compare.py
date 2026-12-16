import sys
import numpy as np, scipy.ndimage as ndi, re

def load(prefix, seed):
    a = np.zeros((4, 48, 128, 128), bool)
    lines = re.findall('HILL (-?\\d+) (-?\\d+) ([\\w./]+)', open(prefix + '_' + seed + '.log').read())
    assert len(lines) == 64, len(lines)
    for x, z, data in lines:
        x = int(x) + (672 if seed == '1024' else 96)
        z = int(z) + 288
        for k, part in enumerate(data.split('/')):
            bits = np.array([int(n, 36) for n in part.split('.')]).reshape(48, 16, 1)
            a[k, :, z:z + 16, x:x + 16] = bits >> np.arange(16) & 1
    return a
for seed in ['1024', '12345']:
    a = load('airA', seed)
    b = load(sys.argv[1] if len(sys.argv) > 1 else 'airB', seed)
    removed = a[0] & b[3]
    air = b[3]
    sky = np.minimum.accumulate(air[::-1], axis=0)[::-1]
    outside = ndi.binary_propagation(sky, mask=air)
    roof = np.zeros_like(air)
    roof[:-1] = b[:3, 1:].any(0)
    lip = roof & removed & outside
    print(seed, removed.sum(), (removed & outside).sum(), lip.sum(), air.sum(), np.sum(air ^ a[3]))
    y, z, x = np.unravel_index(ndi.uniform_filter(lip.astype(float), size=9, mode='constant').argmax(), air.shape)
    print(x - (672 if seed == '1024' else 96), y + 64, z - 288)
