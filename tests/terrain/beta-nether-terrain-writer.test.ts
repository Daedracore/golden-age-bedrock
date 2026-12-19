import assert from "node:assert/strict";
import test from "node:test";
import { NETHER_BLOCK, NETHER_CHUNK_VOLUME, netherBlockIndex } from "../../packs/BP/scripts/world/beta-nether/nether-chunk.js";
import { BetaNetherGenerator } from "../../packs/BP/scripts/world/beta-nether/nether-generator.js";
import { NETHER_WRITE_PHASES, planNetherChunk } from "../../packs/BP/scripts/world/beta-nether/nether-write-plan.js";
import { NetherChunkPhaseWriter } from "../../packs/BP/scripts/world/beta-nether/nether-writer.js";

test("seed-scoped generation can pause, interleave, and replay signed chunks", () => {
  const generator = new BetaNetherGenerator(1024n);
  const first = generator.generate(-3, 2), next = generator.generate(2, -1);
  const work = generator.generateSteps(-3, 2);
  assert.equal(work.next().done, false);
  assert.deepEqual(generator.generate(2, -1).blocks, next.blocks);
  let step = work.next();
  while (!step.done) step = work.next();
  assert.deepEqual(step.value.blocks, first.blocks);
  assert.notStrictEqual(step.value.blocks, first.blocks);
  assert.ok(first.blocks.includes(NETHER_BLOCK.NETHERRACK));
  assert.ok(first.blocks.includes(NETHER_BLOCK.AIR));
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
    assert.equal(first.blocks[netherBlockIndex(x, 0, z)], NETHER_BLOCK.BEDROCK);
    assert.equal(first.blocks[netherBlockIndex(x, 127, z)], NETHER_BLOCK.BEDROCK);
  }
  assert.throws(() => generator.generate(.5, 0), /coordinates/);
});

test("planned volume phases replay exact signed chunk cells without writing air", () => {
  const generated = new BetaNetherGenerator(1024n).generate(-3, 0);
  const plan = planNetherChunk(generated), replay = new Uint8Array(NETHER_CHUNK_VOLUME);
  assert.equal(plan.phases.lava.length > 0, generated.blocks.includes(NETHER_BLOCK.STILL_LAVA));
  assert.equal(plan.phases.gravel.length > 0, generated.blocks.includes(NETHER_BLOCK.GRAVEL));
  for (const phase of NETHER_WRITE_PHASES) {
    for (const { material, from, to } of plan.phases[phase]) {
      assert.equal(phase, material === NETHER_BLOCK.STILL_LAVA ? "lava" : material === NETHER_BLOCK.GRAVEL ? "gravel" : "rigid");
      for (let x = from.x; x <= to.x; x++) for (let y = from.y; y <= to.y; y++) for (let z = from.z; z <= to.z; z++) {
        assert.ok(x >= -48 && x <= -33 && z >= 0 && z < 16 && y >= 0 && y < 128);
        const i = netherBlockIndex(x + 48, y, z);
        assert.equal(replay[i], NETHER_BLOCK.AIR);
        replay[i] = material;
      }
    }
  }
  assert.deepEqual(replay, generated.blocks);
});

test("chunk-phase cursor respects unwritable state, budget, completion and native failure", () => {
  const blocks = new Uint8Array(NETHER_CHUNK_VOLUME);
  for (const x of [0, 5, 10]) blocks[netherBlockIndex(x, 0, 0)] = NETHER_BLOCK.BEDROCK;
  const plan = planNetherChunk({ cx: -1, cz: 2, blocks });
  let writable = false, now = 0, fail = false;
  const cells: number[] = [];
  const writer = new NetherChunkPhaseWriter(plan, "rigid", {
    isWritable(cx, cz) { assert.deepEqual([cx, cz], [-1, 2]); return writable; },
    fill({ from }) {
      if (fail) throw Error("simulated native fill failure");
      cells.push(from.x);
      now += 5;
    },
  }, () => now);
  assert.deepEqual(writer.advance(), { state: "unwritable", written: 0, remaining: 3 });
  writable = true;
  assert.deepEqual(writer.advance(), { state: "pending", written: 1, remaining: 2 });
  fail = true;
  assert.throws(() => writer.advance(), /native fill failure/);
  fail = false;
  assert.deepEqual(writer.advance({ maxBoxes: 1, milliseconds: 50 }), { state: "pending", written: 1, remaining: 1 });
  assert.deepEqual(writer.advance(), { state: "complete", written: 1, remaining: 0 });
  assert.deepEqual(writer.advance(), { state: "complete", written: 0, remaining: 0 });
  assert.deepEqual(cells, [-16, -11, -6]);
});
