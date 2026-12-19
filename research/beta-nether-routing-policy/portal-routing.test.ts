import assert from "node:assert/strict";
import { test } from "node:test";
import { BETA_NETHER, BETA_OVERWORLD, choosePortalDestination, portalDestinationHint,
  type PortalFrame } from "./portal-routing.js";

const overworld: PortalFrame = {
  dimension: BETA_OVERWORLD, origin: { x: -129, y: 81, z: 137 }, axis: "x",
};
const nether: PortalFrame = {
  dimension: BETA_NETHER, origin: { x: -17, y: 81, z: 17 }, axis: "x",
};

test("Nether hints floor signed X and Z, while return hints multiply and retain Y", () => {
  assert.deepEqual(portalDestinationHint(overworld), { dimension: BETA_NETHER, near: nether.origin });
  assert.deepEqual(portalDestinationHint({ ...overworld, origin: { x: 136, y: 21, z: -1 } }),
    { dimension: BETA_NETHER, near: { x: 17, y: 21, z: -1 } });
  assert.deepEqual(portalDestinationHint(nether),
    { dimension: BETA_OVERWORLD, near: { x: -136, y: 81, z: 136 } });
});

test("reciprocal links find the actual frame rather than rounding the return hint", () => {
  const result = choosePortalDestination(nether, [
    { frame: { ...overworld, origin: { x: -136, y: 81, z: 136 } } },
    { frame: overworld, linkedTo: nether },
  ], 2);
  assert.deepEqual(result, { kind: "reuse", frame: overworld });
});

test("nearest unpaired destination uses a stable tie break and respects other links", () => {
  const closest = nether;
  const one: PortalFrame = { ...nether, origin: { x: -18, y: 81, z: 17 } };
  const two: PortalFrame = { ...nether, origin: { x: -16, y: 81, z: 17 } };
  const occupiedBy = { ...overworld, origin: { x: 120, y: 81, z: 135 } };
  const candidates = [
    { frame: overworld }, { frame: closest, linkedTo: occupiedBy },
    { frame: two }, { frame: one },
  ];
  const expected = { kind: "reuse", frame: one };
  assert.deepEqual(choosePortalDestination(overworld, candidates, 2), expected);
  assert.deepEqual(choosePortalDestination(overworld, candidates.reverse(), 2), expected);
  assert.deepEqual(choosePortalDestination(overworld, [ { frame: one } ], 0),
    { kind: "find-safe-site", dimension: BETA_NETHER, near: nether.origin });
});
