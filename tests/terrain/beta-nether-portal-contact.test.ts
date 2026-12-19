import assert from "node:assert/strict";
import { test } from "node:test";
import { advancePortalContact, CLEAR } from
    "../../packs/BP/scripts/world/beta-nether/portal-contact.ts";

const BETA = "beta:0:64:0:x";
const NETHER = "nether:-4:50:3:z";
const advance = advancePortalContact;

test("must remain in the same frame for the full dwell", () => {
    const first = advance(CLEAR, BETA, 12, 20).state;
    assert.equal(advance(first, BETA, 31, 20).travel, false);
    assert.equal(advance(first, BETA, 32, 20).travel, true);
    const otherFrame = advance(first, NETHER, 31, 20).state;
    assert.equal(advance(otherFrame, NETHER, 32, 20).travel, false);
    const steppedOut = advance(first, null, 30, 20).state;
    assert.equal(advance(steppedOut, BETA, 31, 20).travel, false);
});

test("arrival does not bounce until the traveller has left and re-entered", () => {
    const first = advance(CLEAR, BETA, 10, 20).state;
    const departure = advance(first, BETA, 30, 20);
    assert.equal(departure.travel, true);
    assert.equal(advance(departure.state, NETHER, 100, 20).travel, false);
    const outside = advance(departure.state, null, 101, 20).state;
    const returned = advance(outside, NETHER, 102, 20).state;
    assert.equal(advance(returned, NETHER, 122, 20).travel, true);
});

test("a second traveller can independently enter a frame while the first is locked", () => {
    const departure = advance(CLEAR, BETA, 42, 0);
    assert.equal(departure.travel, true);
    const guest = advance(CLEAR, BETA, 42, 20);
    assert.equal(guest.travel, false);
    assert.equal(advance(departure.state, BETA, 62, 20).travel, false);
    assert.equal(advance(guest.state, BETA, 62, 20).travel, true);
});
