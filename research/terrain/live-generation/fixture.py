"""Create a private writer benchmark fixture from our own Gargamel pilot pack."""
import json
import pathlib
import struct
import sys
import zipfile

class NBT:
    def __init__(self, data):
        self.data = data
        self.i = 0
    def number(self, fmt):
        value, = struct.unpack_from('<' + fmt, self.data, self.i)
        self.i += struct.calcsize('<' + fmt)
        return value
    def string(self):
        size = self.number('H')
        result = self.data[self.i:self.i+size].decode()
        self.i += size
        return result
    def read(self, tag):
        if tag == 8:
            return self.string()
        if tag == 9:
            kind = self.number('B')
            return [self.read(kind) for _ in range(self.number('i'))]
        if tag == 10:
            result = {}
            while kind := self.number('B'):
                name = self.string()
                result[name] = self.read(kind)
            return result
        if tag in (1, 2, 3, 4, 5, 6):
            return self.number('bhiqfd'[tag-1])
        raise ValueError(tag)

def main(pack, outfile):
    palette = ['minecraft:air']
    chunks = []
    with zipfile.ZipFile(pack) as archive:
        for x in (1, 2, 3):
            for z in (1, 2, 3):
                nbt = NBT(archive.read(f'structures/goldenrock_pilot/tile_{x}_{z}.mcstructure'))
                assert nbt.number('B') == 10 and nbt.string() == ''
                data = nbt.read(10)
                assert data['size'] == [16, 128, 16]
                tile = data['structure']
                local = [entry['name'] for entry in tile['palette']['default']['block_palette']]
                indices = tile['block_indices'][0]
                for name in local:
                    if name not in palette:
                        palette.append(name)
                values = [0 if i < 0 else palette.index(local[i]) for i in indices]
                runs = []
                for value in values:
                    if runs and runs[-2] == value:
                        runs[-1] += 1
                    else:
                        runs += [value, 1]
                chunks.append([x-2, z-2, runs])
    pathlib.Path(outfile).write_text(
        'export const palette='+json.dumps(palette,separators=(',',':'))+';\n'
        'export const chunks='+json.dumps(chunks,separators=(',',':'))+';\n')

if __name__ == '__main__':
    main(*sys.argv[1:])
