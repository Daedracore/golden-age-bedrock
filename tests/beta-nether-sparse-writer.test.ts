import assert from "node:assert/strict";
import test from "node:test";
import { NETHER_BLOCK } from "../packs/BP/scripts/world/beta-nether/nether-chunk.ts";
import { type NetherVolume, type NetherWritePlan } from "../packs/BP/scripts/world/beta-nether/nether-write-plan.ts";
import { type NetherSparseFill } from "../packs/BP/scripts/world/beta-nether/nether-sparse-fill.ts";
import { NetherChunkPhaseWriter } from "../packs/BP/scripts/world/beta-nether/nether-writer.ts";

test("live Nether rigid batching is capped, cursor-safe, and leaves physical fills ordered", () => {
  const singles = Array.from({ length: 400 }, (_, i) => {
    const point = { x: 0, y: Math.floor(i / 16), z: i % 16 };
    return { material: NETHER_BLOCK.NETHERRACK, from: point, to: point };
  });
  const large = { material: NETHER_BLOCK.BEDROCK, from: { x: 1, y: 0, z: 0 }, to: { x: 15, y: 0, z: 15 } };
  const gravel = { material: NETHER_BLOCK.GRAVEL, from: { x: 2, y: 1, z: 0 }, to: { x: 2, y: 3, z: 0 } };
  const lava = { material: NETHER_BLOCK.STILL_LAVA, from: { x: 2, y: 4, z: 0 }, to: { x: 2, y: 4, z: 0 } };
  const plan: NetherWritePlan = { cx: 0, cz: 0, phases: { rigid: [...singles, large], gravel: [gravel], lava: [lava] } };
  const lists: NetherSparseFill[] = [], boxes: NetherVolume[] = [];
  let loaded = false;
  const sink = {
    isWritable: () => loaded,
    fill: (box: NetherVolume) => { boxes.push(box); },
    fillSparse: (list: NetherSparseFill) => { lists.push(list); },
  };
  const slice = { maxBoxes: 1, milliseconds: 7 };
  const w = new NetherChunkPhaseWriter(plan, "rigid", sink, () => 0);
  assert.equal(w.advance(slice).state, "unwritable");
  loaded = true;
  assert.deepEqual(w.advance(slice), { state: "pending", written: 1, remaining: 2 });
  assert.deepEqual(w.advance(slice), { state: "pending", written: 1, remaining: 1 });
  assert.deepEqual(w.advance(slice), { state: "complete", written: 1, remaining: 0 });
  assert.deepEqual(w.advance(slice), { state: "complete", written: 0, remaining: 0 });
  assert.deepEqual(boxes, [large]);
  assert.deepEqual(lists.map((list) => list.positions.length), [384, 16]);
  assert.deepEqual(lists.flatMap((list) => list.positions), singles.map((box) => box.from));
  assert(lists.every((list) => list.material === NETHER_BLOCK.NETHERRACK));
  new NetherChunkPhaseWriter(plan, "gravel", sink, () => 0).advance(slice);
  new NetherChunkPhaseWriter(plan, "lava", sink, () => 0).advance(slice);
  assert.deepEqual(boxes, [large, gravel, lava]);
  assert.equal(lists.length, 2);
});
