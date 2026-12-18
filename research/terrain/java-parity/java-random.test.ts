import assert from "node:assert/strict";
import test from "node:test";
import { betaSeed, JavaRandom } from "./java-random.ts";

test("text and full-width signed seeds", () => {
  assert.equal(betaSeed("gargamel"), -1623774494n);
  assert.equal(betaSeed("9223372036854775807"), 9223372036854775807n);
  assert.equal(betaSeed("-9223372036854775808"), -9223372036854775808n);
  assert.throws(() => betaSeed(""));
});

for (const [seed, int, bound, long, double] of [
  [0n, -1155484576, 8, 4437113781045784766n, 0.6374174253501083],
  [1024n, -1549467450, 1, -2693257688214880446n, 0.6219770304307501],
  [-1623774494n, 629742130, 7, 6523672869718328794n, 0.9199805656960368],
] as const) {
  test("matches java.util.Random stream for " + seed, () => {
    const random = new JavaRandom(seed);
    assert.equal(random.nextInt(), int);
    assert.equal(random.nextInt(10), bound);
    assert.equal(random.nextLong(), long);
    assert.equal(random.nextDouble(), double);
    assert.throws(() => random.nextInt(0), RangeError);
  });
}
