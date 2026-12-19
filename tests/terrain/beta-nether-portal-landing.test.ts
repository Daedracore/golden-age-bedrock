import assert from "node:assert/strict";
import { test } from "node:test";
import { framePoint, type GridPoint, type PortalFrame } from
    "../../packs/BP/scripts/world/beta-nether/portal-frame.js";
import { canBuildPortal, frameRim, portalSites, safeStandingPoint } from
    "../../packs/BP/scripts/world/beta-nether/portal-landing.js";

const frame: PortalFrame = { origin: { x: -16, y: 40, z: 7 }, axis: "x" };
const key = ({ x, y, z }: GridPoint) => `${x}:${y}:${z}`;

test("prefers dry supported footing and rejects water, fire and unreadable floor", () => {
    const map = new Map<string, string>();
    const set = (x: number, y: number, z: number, id: string) => map.set(key({ x, y, z }), id);
    const read = (point: GridPoint) => map.get(key(point));
    set(-16, 39, 8, "minecraft:lava");
    set(-16, 40, 8, "minecraft:air");
    set(-16, 41, 8, "minecraft:air");
    set(-16, 39, 6, "minecraft:netherrack");
    set(-16, 40, 6, "minecraft:fire");
    set(-16, 41, 6, "minecraft:air");
    assert.equal(safeStandingPoint(frame, read), undefined);
    set(-16, 40, 6, "minecraft:air");
    assert.deepEqual(safeStandingPoint(frame, read), { x: -15.5, y: 40, z: 6.5 });
});

test("new rim needs clear air and must not overwrite a chest", () => {
    const map = new Map<string, string>();
    const read = (point: GridPoint) => map.get(key(point)) ?? "minecraft:air";
    map.set(key({ x: -16, y: 39, z: 8 }), "minecraft:netherrack");
    assert.ok(canBuildPortal(frame, read));
    assert.equal(new Set(Array.from(frameRim(frame), key)).size, 14);
    map.set(key(framePoint(frame, 0, -1)), "minecraft:chest");
    assert.equal(canBuildPortal(frame, read), false);
});

test("portal search preserves signed X/Z and stays inside the buildable height", () => {
    const hint = { x: -257, y: 127, z: -1 };
    const found = Array.from(portalSites(hint, 1));
    assert.deepEqual(found[0], { origin: { ...hint, y: 123 }, axis: "x" });
    assert.ok(found.every(({ origin }) =>
        origin.y >= 2 && origin.y <= 123 && Math.abs(origin.x - hint.x) <= 1 && Math.abs(origin.z - hint.z) <= 1));
});
