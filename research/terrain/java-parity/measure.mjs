import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const width = 80, height = 128, columns = width ** 2;
const size = columns * height;
const fluids = new Set([8, 9, 10, 11]);
const landscape = new Set([1, 2, 3, 7, 12, 13, 24, 79, 80, 82]);
function read(path) {
  const blocks = readFileSync(path);
  if (blocks.length !== size) throw new Error(path + ": expected " + size + " bytes");
  return blocks;
}
function naturalSurface(blocks, col) {
  for (let y = height - 1; y >= 0; --y)
    if (landscape.has(blocks[col * height + y])) return y;
  return -1;
}
const [referencePath, candidatePath] = process.argv.slice(2);
if (!referencePath || !candidatePath) throw new Error("node measure.mjs reference.bin candidate.bin");
const a = read(referencePath), b = read(candidatePath);
let blockMismatches = 0, occupancyMismatches = 0, heightMismatches = 0;
let absHeightError = 0, maxHeightError = 0, waterPresenceMismatches = 0;
const idPairs = new Map();
const extents = { reference: [128, -1], candidate: [128, -1] };
for (let col = 0; col < columns; col++) {
  const ay = naturalSurface(a, col), by = naturalSurface(b, col);
  const error = Math.abs(ay - by);
  if (error) heightMismatches++;
  absHeightError += error;
  maxHeightError = Math.max(maxHeightError, error);
  for (const [h, e] of [[ay, extents.reference], [by, extents.candidate]]) {
    e[0] = Math.min(e[0], h);
    e[1] = Math.max(e[1], h);
  }
  let aWater = false, bWater = false;
  for (let y = 0; y < height; y++) {
    const i = col * height + y, x = a[i], z = b[i];
    aWater ||= x === 8 || x === 9;
    bWater ||= z === 8 || z === 9;
    if (x === z) continue;
    blockMismatches++;
    if ((x !== 0 && !fluids.has(x)) !== (z !== 0 && !fluids.has(z))) occupancyMismatches++;
    const key = x + " → " + z;
    idPairs.set(key, (idPairs.get(key) ?? 0) + 1);
  }
  if (aWater !== bWater) waterPresenceMismatches++;
}
const sha256 = x => createHash("sha256").update(x).digest("hex");
console.log(JSON.stringify({
  blocks: size, columns, blockMismatches, occupancyMismatches, heightMismatches,
  meanAbsoluteSurfaceYError: Number((absHeightError / columns).toFixed(4)),
  maxHeightError, waterPresenceMismatches, extents,
  referenceSha256: sha256(a), candidateSha256: sha256(b),
  topBlockIdDifferences: [...idPairs].sort((l, r) => r[1] - l[1]).slice(0, 10),
}, null, 2));
