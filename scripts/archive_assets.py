"""Generate the Archive book's small original pixel texture."""
import json, struct, zlib

def add_archive(files, kind):
    if kind != "RP":
        return
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    rows = []
    for y in range(16):
        row = bytearray()
        for x in range(16):
            if y < 8 and x < 10:
                c = (207, 191, 150) if x % 5 in (0, 4) else (224, 211, 175)
                if y in (2, 4, 6) and x % 5 in (1, 2, 3):
                    c = (139, 122, 92)
            elif y < 8:
                c = (186, 169, 131) if y % 2 else (214, 199, 160)
            else:
                c = (105, 70, 43) if (x+y)%3 else (120, 82, 49)
            row.extend(c)
        rows.append(b"\0" + row)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB",16,16,8,2,0,0,0)) + chunk(b"IDAT",zlib.compress(b"".join(rows))) + chunk(b"IEND",b"")
    files["textures/blocks/ga_ancient_book.png"] = png
    path = "textures/terrain_texture.json"
    atlas = json.loads(files[path])
    atlas["texture_data"]["ga_ancient_book"] = {"textures":"textures/blocks/ga_ancient_book"}
    files[path] = json.dumps(atlas).encode()
