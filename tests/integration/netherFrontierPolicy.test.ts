import assert from "node:assert/strict";
import { test } from "node:test";
import {
    frontierFallbacks, needsFrontierRecovery, normalizedFrontierFoot, persistentFrontierPoint,
} from "../../packs/BP/scripts/world/beta-nether/frontier-policy.ts";

const near = { x: -2.5, y: 42, z: 4.5 };
const fallback = { x: 6.5, y: 40, z: -6.5 };

test("an unfinished chunk triggers rollback even before falling", () => {
    assert.equal(needsFrontierRecovery(false, near), true);
    assert.equal(needsFrontierRecovery(true, near), false);
    assert.equal(needsFrontierRecovery(true, { ...near, y: -1 }), true);
});

test("fall back only to freshly revalidated positions, with the nearby point first", () => {
    assert.deepEqual([...frontierFallbacks(near, fallback, () => true)], [near, fallback]);
    assert.deepEqual([...frontierFallbacks(near, fallback, (p) => p === fallback)], [fallback]);
    assert.deepEqual([...frontierFallbacks(near, fallback, () => false)], []);
    assert.deepEqual([...frontierFallbacks(near, { ...near }, () => true)], [near]);
});

test("anchor normalization handles negative coordinates and fractional footing", () => {
    assert.deepEqual(normalizedFrontierFoot({ x: -2.1, y: 41.875, z: 4.9 }), near);
    assert.deepEqual(normalizedFrontierFoot({ x: -2.1, y: 42.0000001, z: 4.9 }), near);
});

test("saved anchors cannot point below the floor, into invalid bounds, or to another schema", () => {
    assert.deepEqual(persistentFrontierPoint(JSON.stringify(near)), near);
    for (const bad of [undefined, "not JSON", "[]", "{}", JSON.stringify({ ...near, y: 0 }),
        JSON.stringify({ ...near, y: 127 }), JSON.stringify({ ...near, y: 5.5 }),
        JSON.stringify({ ...near, x: -31_000_000 }), '{"x":0,"y":16,"z":1e999}']) {
        assert.equal(persistentFrontierPoint(bad), undefined);
    }
});
