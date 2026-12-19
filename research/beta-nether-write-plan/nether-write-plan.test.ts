import assert from "node:assert/strict";
import { test } from "node:test";
import { planNetherWrites } from "./nether-write-plan.js";

const locate = (x: number, y: number, z: number) => (x * 16 + z) * 128 + y;

test("asymmetric terrain converts from the parity layout without axis swaps", () => {
  const input = new Uint8Array(32768);
  for (const [x, y, z, id] of [
    [0, 0, 0, 7], [15, 127, 2, 7], [13, 31, 2, 11], [9, 64, 1, 13],
    [3, 114, 0, 87], [3, 114, 1, 87], [0, 65, 15, 88],
  ]) input[locate(x, y, z)] = id;
  const before = input.slice();
  const output = new Uint8Array(32768);
  const { solids, fluids } = planNetherWrites(input);
  assert.deepEqual(input, before);
  assert.equal(fluids.length, 1);
  assert.equal(fluids[0].block, "minecraft:lava");
  assert.ok(solids.every(box => box.id !== 11));
  for (const box of [...solids, ...fluids]) {
    for (let x = box.x; x <= box.x1; x++) for (let y = box.y; y <= box.y1; y++) {
      for (let z = box.z; z <= box.z1; z++) {
        const i = locate(x, y, z);
        assert.equal(output[i], 0);
        output[i] = box.id;
      }
    }
  }
  assert.deepEqual(output, before);
});

test("write plan fails safely on unsupported material or dimensions", () => {
  assert.throws(() => planNetherWrites(new Uint8Array(32)), /full 16×128×16/);
  const input = new Uint8Array(32768);
  input[locate(3, 17, 6)] = 255;
  assert.throws(() => planNetherWrites(input), /Unsupported Nether block ID: 255/);
});
