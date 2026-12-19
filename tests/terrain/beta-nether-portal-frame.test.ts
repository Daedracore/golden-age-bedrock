import assert from "node:assert/strict";
import { test } from "node:test";
import { aperture, canRelightFrame, frameAboveFloor, frameAroundOpening, framePoint, isFrame, litFrameAt } from
    "../../packs/BP/scripts/world/beta-nether/portal-frame.ts";
import type { GridPoint, PortalFrame } from "../../packs/BP/scripts/world/beta-nether/portal-frame.ts";

const PORTAL = "goldenrock:beta_portal";
const AIR = "minecraft:air";
const OBSIDIAN = "minecraft:obsidian";
const key = ({ x, y, z }: GridPoint) => `${x}:${y}:${z}`;

function mockFrame(frame: PortalFrame, interior = AIR) {
    const cells = new Map<string, string>();
    const set = (across: number, up: number, value: string) =>
        cells.set(key(framePoint(frame, across, up)), value);
    for (let across = 0; across < 2; across++) {
        set(across, -1, OBSIDIAN);
        set(across, 3, OBSIDIAN);
    }
    for (let up = 0; up < 3; up++) {
        set(-1, up, OBSIDIAN);
        set(2, up, OBSIDIAN);
    }
    for (const point of aperture(frame)) cells.set(key(point), interior);
    return { cells, set, read: (point: GridPoint) => cells.get(key(point)) };
}

for (const axis of ["x", "z"] as const) {
    const frame = { origin: { x: -16, y: 40, z: -1 }, axis };
    test(`lights either floor block on the ${axis} axis without corners`, () => {
        const { read } = mockFrame(frame);
        assert.equal(new Set(Array.from(aperture(frame), key)).size, 6);
        assert.ok(isFrame(frame, read, AIR));
        assert.deepEqual(frameAboveFloor(framePoint(frame, 0, -1), read), frame);
        assert.deepEqual(frameAboveFloor(framePoint(frame, 1, -1), read), frame);
        assert.equal(frameAboveFloor(framePoint(frame, -1, -1), read), undefined);
    });

    test(`accepts all six lit ${axis} contacts but refuses broken or unreadable frames`, () => {
        const { cells, read, set } = mockFrame(frame, PORTAL);
        for (const point of aperture(frame)) assert.deepEqual(litFrameAt(point, read, PORTAL), frame);
        assert.equal(frameAboveFloor(framePoint(frame, 0, -1), read), undefined);
        cells.delete(key(framePoint(frame, 0, 0)));
        assert.equal(litFrameAt(framePoint(frame, 1, 0), read, PORTAL), undefined);
        set(0, 0, PORTAL);
        set(2, 1, "minecraft:stone");
        assert.equal(litFrameAt(framePoint(frame, 1, 0), read, PORTAL), undefined);
    });
}

test("can repair a partial portal, but not a broken rim, obstructed opening or unreadable chunk", () => {
    const frame = { origin: { x: 6, y: 42, z: -17 }, axis: "z" as const };
    const { cells, read, set } = mockFrame(frame);
    set(0, 0, PORTAL);
    const otherOpening = framePoint(frame, 1, 0);
    assert.equal(isFrame(frame, read, PORTAL), false);
    assert.equal(canRelightFrame(frame, read, PORTAL), true);
    assert.deepEqual(frameAroundOpening(otherOpening, read, PORTAL), frame);
    set(1, 1, "minecraft:water");
    assert.equal(canRelightFrame(frame, read, PORTAL), false);
    set(1, 1, AIR);
    cells.delete(key(framePoint(frame, 1, 1)));
    assert.equal(canRelightFrame(frame, read, PORTAL), false);
    set(1, 1, AIR);
    set(-1, 1, AIR);
    assert.equal(canRelightFrame(frame, read, PORTAL), false);
});
