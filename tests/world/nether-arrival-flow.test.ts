import assert from "node:assert/strict";
import { test } from "node:test";
import { arrivalFall } from "../../packs/BP/scripts/world/beta-nether/nether-arrival-flow.js";
import { NETHER_BLOCK } from "../../packs/BP/scripts/world/beta-nether/nether-chunk.js";

const source = { x: 2, y: 50, z: 1 };
const read = ({ x, y, z }: typeof source) => x === 3 && z === 1 && y >= 45 ? "minecraft:air" : "minecraft:netherrack";
const raw = (x: number, y: number, z: number) =>
    read({ x, y, z }) === "minecraft:air" ? NETHER_BLOCK.AIR : NETHER_BLOCK.NETHERRACK;

test("stages lateral lava with Bedrock's non-source native falling states to a real floor", () => {
    assert.deepEqual(arrivalFall(source, raw, read, () => true).map(({ y, depth }) => [y, depth]),
        [[50, 2], [49, 10], [48, 10], [47, 10], [46, 10], [45, 10]]);
});
test("does not stage any lava if part of the column is protected or edited", () => {
    assert.deepEqual(arrivalFall(source, raw, read, (p) => p.y !== 47), []);
    assert.deepEqual(arrivalFall(source, raw, (p) => p.y === 48 && p.x === 3 && p.z === 1 ? "minecraft:chest" : read(p), () => true), []);
});
test("stages nothing without verified natural floor or a contiguous natural opening", () => {
    assert.deepEqual(arrivalFall(source, (x, y, z) => y === 44 ? undefined : raw(x,y,z), read, () => true), []);
    assert.deepEqual(arrivalFall(source, (x, y, z) => y === 44 ? 255 : raw(x,y,z),
        (p) => p.y === 44 ? undefined : read(p), () => true), []);
    assert.deepEqual(arrivalFall(source, raw, (p) => p.x === 3 && p.y === 50 ? "minecraft:gravel" : read(p), () => true), []);
});
