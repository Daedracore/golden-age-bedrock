import assert from "node:assert/strict";
import { test } from "node:test";
import { createPortalCatalog } from "../../packs/BP/scripts/world/beta-nether/portal-catalog.js";
import { BETA_NETHER, BETA_OVERWORLD, portalDestinationFromPoint, type PortalFrame } from "../../packs/BP/scripts/world/beta-nether/portal-routing.js";

function mockCatalog() {
    const properties = new Map<string, string>();
    const storage = {
        getDynamicProperty: (key: string) => properties.get(key),
        setDynamicProperty: (key: string, value: string) => { properties.set(key, value); },
    };
    return { properties, storage, catalog: createPortalCatalog(storage) };
}

function frame(x: number, z: number, y = 60, dimension: PortalFrame["dimension"] = BETA_NETHER,
    axis: PortalFrame["axis"] = "x"): PortalFrame {
    return { dimension, origin: { x, y, z }, axis };
}

test("a fresh source can reuse the same lit frame previously found for another source", () => {
    const { catalog, storage } = mockCatalog();
    const destination = frame(-17, 17);
    catalog.remember(destination);
    catalog.remember(destination);
    const reopened = createPortalCatalog(storage);
    assert.deepEqual(reopened.nearby(BETA_NETHER, { x: -17, y: 60, z: 17 }, 128), [destination]);
    assert.deepEqual(reopened.nearby(BETA_NETHER, { x: -20, y: 60, z: 19 }, 128), [destination]);
});

test("nearest valid candidate is measured in three dimensions, not just X/Z", () => {
    const { catalog } = mockCatalog();
    const high = frame(-64, -64, 88);
    const low = frame(-72, -64, 60);
    catalog.remember(high);
    catalog.remember(low);
    assert.deepEqual(catalog.nearby(BETA_NETHER, { x: -64, y: 60, z: -64 }, 128), [low, high]);
    assert.deepEqual(catalog.nearby(BETA_NETHER, { x: -64, y: 90, z: -64 }, 128), [high, low]);
});

test("signed buckets cover square bounds and the second aperture cell, without leakage", () => {
    const { catalog } = mockCatalog();
    const atNegativeEdge = frame(-129, -128);
    const outsideNegativeEdge = frame(-130, -128);
    const atPositiveEdge = frame(128, 128);
    const outsidePositiveEdge = frame(129, 128);
    const otherDimension = frame(-129, -128, 60, BETA_OVERWORLD);
    for (const entry of [atNegativeEdge, outsideNegativeEdge, atPositiveEdge, outsidePositiveEdge, otherDimension]) {
        catalog.remember(entry);
    }
    assert.deepEqual(catalog.nearby(BETA_NETHER, { x: 0, y: 60, z: 0 }, 128), [atNegativeEdge, atPositiveEdge]);
    assert.deepEqual(catalog.nearby(BETA_OVERWORLD, { x: 0, y: 60, z: 0 }, 128), [otherDimension]);
    assert.deepEqual(catalog.nearby(BETA_NETHER, { x: -128, y: 60, z: -128 }, 0), [atNegativeEdge]);
});

test("forgetting one confirmed broken frame preserves unrelated entries and refuses corrupt storage", () => {
    const { properties, catalog } = mockCatalog();
    const a = frame(-11, -4);
    const b = frame(-12, -5);
    catalog.remember(a);
    catalog.remember(b);
    catalog.forget(a);
    assert.deepEqual(catalog.nearby(BETA_NETHER, { x: -11, y: 60, z: -4 }, 30), [b]);
    const key = [...properties.keys()][0];
    properties.set(key, "[[1000,60,1000,\"x\"]]");
    assert.throws(() => catalog.remember(a), /Invalid portal catalog entries/);
    assert.equal(properties.get(key), "[[1000,60,1000,\"x\"]]");
});

test("entry points scale 8:1 independently of safe landing and leave the Y band unchanged", () => {
    const fromOverworld = portalDestinationFromPoint(BETA_OVERWORLD, { x: -128.01, y: 81.8, z: 143.99 });
    assert.deepEqual(fromOverworld, { dimension: BETA_NETHER, near: { x: -17, y: 81, z: 17 } });
    const fromNether = portalDestinationFromPoint(BETA_NETHER, { x: -17.5, y: 40.8, z: 17.5 });
    assert.deepEqual(fromNether, { dimension: BETA_OVERWORLD, near: { x: -140, y: 40, z: 140 } });
    const justBelowZero = portalDestinationFromPoint(BETA_OVERWORLD, { x: -0.001, y: 10, z: 0 });
    assert.deepEqual(justBelowZero.near, { x: -1, y: 10, z: 0 });
    assert.equal(portalDestinationFromPoint(BETA_OVERWORLD, { x: -128, y: 80, z: 0 }).near.x, -16);
});
