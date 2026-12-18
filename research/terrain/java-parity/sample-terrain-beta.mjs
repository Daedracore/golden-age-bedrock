// Optional external comparator. The user provides their own extracted release.
// It loads only the generator module, not the Minecraft add-on runtime or pack.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import { betaSeed } from "./java-random.ts";

const [modulePath, seed, output] = process.argv.slice(2);
if (!modulePath || !seed || !output)
  throw new Error("node sample-terrain-beta.mjs /path/to/bedrockGenerator.js seed output.bin");
const { Beta173BedrockGenerator } = await import(pathToFileURL(resolve(modulePath)).href);
const generator = new Beta173BedrockGenerator(betaSeed(seed));
const data = Buffer.alloc(80 * 80 * 128);
const normalized = new Map([[201, 17], [202, 17], [203, 18], [204, 18], [205, 78]]);
for (let cx = -2; cx <= 2; cx++) {
  for (let cz = -2; cz <= 2; cz++) {
    const { blocks } = generator.generateChunk(cx, cz);
    if (blocks.length !== 16 * 16 * 128) throw new Error("Unexpected chunk size");
    for (let lx = 0; lx < 16; lx++) for (let lz = 0; lz < 16; lz++) {
      const col = (cx * 16 + lx + 32) * 80 + (cz * 16 + lz + 32);
      for (let y = 0; y < 128; y++) {
        const id = blocks[(lx * 16 + lz) * 128 + y];
        if (id > 255 || id < 0) throw new Error("Unexpected block ID: " + id);
        data[col * 128 + y] = normalized.get(id) ?? id;
      }
    }
  }
}
writeFileSync(output, data, { flag: "wx" });
