import assert from "node:assert/strict";
import { test } from "node:test";
import { nextStreamRequest } from "../../packs/BP/scripts/world/beta-nether/stream-fairness.ts";

const a = { id: "a" }, b = { id: "b" }, c = { id: "c" };

test("two separated moving players keep taking turns even if the view order reverses", () => {
    let cursor: string | undefined;
    const visited: string[] = [];
    for (let frame = 0; frame < 16; frame++) {
        const result = nextStreamRequest(frame % 2 === 0 ? [b, a] : [a, b], cursor,
            ({ id }) => id + ":" + frame);
        assert.ok(result);
        cursor = result.player.id;
        visited.push(result.request);
    }
    assert.deepEqual(visited.map((entry) => entry[0]), [..."abababababababab"]);
});

test("empty frontiers are skipped without delaying the other player", () => {
    assert.equal(nextStreamRequest([a, b], "a", ({ id }) => id === "a" ? "chunk" : undefined)?.player, a);
    assert.equal(nextStreamRequest([a, b], "a", () => undefined), undefined);
    assert.equal(nextStreamRequest([], "a", () => "chunk"), undefined);
});

test("a departed player leaves only a cursor, not a retained player reference", () => {
    assert.equal(nextStreamRequest([c, a], "b", ({ id }) => id)?.player, c);
    assert.equal(nextStreamRequest([a], "c", () => 0)?.request, 0);
});

test("a shared frontier supplies only the unfinished chunk after the earlier write", () => {
    const pending = [42, 43];
    const request = () => pending[0];
    const first = nextStreamRequest([a, b], undefined, request);
    assert.equal(first?.request, 42);
    pending.shift();
    const second = nextStreamRequest([b, a], first?.player.id, request);
    assert.equal(second?.player, b);
    assert.equal(second?.request, 43);
});
