import assert from "node:assert/strict";
import { test } from "node:test";
import {
    BETA_NETHER, BETA_OVERWORLD, localBrokenNetherEndpoint, portalDestinationHint,
    type KnownPortalEndpoint, type PortalFrame,
} from "../../packs/BP/scripts/world/beta-nether/portal-routing.ts";
import { createPortalStore } from "../../packs/BP/scripts/world/beta-nether/world-portal-store.ts";

const ow = (x: number, z = 137): PortalFrame =>
    ({ dimension: BETA_OVERWORLD, origin: { x, y: 81, z }, axis: "x" });
const nether = (x: number, z = 14, y = 33): PortalFrame =>
    ({ dimension: BETA_NETHER, origin: { x, y, z }, axis: "x" });
const old = nether(-14), fresh = nether(-14, 20), original = ow(-129);
const duplicate = nether(-13), alternate = ow(-313);
const oldLink: KnownPortalEndpoint = { frame: old, opposite: original };
const secondLink: KnownPortalEndpoint = { frame: duplicate, opposite: alternate };

function store(value: unknown = undefined) {
    let raw = value, writes = 0;
    const links = createPortalStore({
        getDynamicProperty: () => raw,
        setDynamicProperty: (_key, newValue) => { writes++; raw = newValue; },
    }, "test");
    return { links, raw: () => raw, writes: () => writes };
}

test("only one nearby, loaded and definitely broken Nether endpoint can be considered", () => {
    assert.deepEqual(localBrokenNetherEndpoint(fresh, [oldLink], () => "broken"), oldLink);
    assert.equal(localBrokenNetherEndpoint(fresh, [oldLink], () => "valid"), undefined);
    assert.equal(localBrokenNetherEndpoint(fresh, [oldLink], () => "unavailable"), undefined);
    assert.equal(localBrokenNetherEndpoint(fresh, [oldLink, secondLink], () => "broken"), undefined);
    assert.equal(localBrokenNetherEndpoint(fresh, [oldLink, secondLink],
        (frame) => frame === old ? "broken" : "unavailable"), undefined);
    assert.deepEqual(localBrokenNetherEndpoint(fresh, [oldLink, secondLink],
        (frame) => frame === old ? "broken" : "valid"), oldLink);
    assert.equal(localBrokenNetherEndpoint(original, [oldLink], () => "broken"), undefined);
});

test("orphan recovery is tight at horizontal and vertical boundaries; signed standard hint remains separate", () => {
    assert.deepEqual(localBrokenNetherEndpoint(nether(-14, 22, 37), [oldLink], () => "broken"), oldLink);
    for (const frame of [nether(-14, 23), nether(-14, 20, 38), nether(-8, 20), nether(-114)]) {
        assert.equal(localBrokenNetherEndpoint(frame, [oldLink], () => "broken"), undefined);
    }
    assert.deepEqual(portalDestinationHint(nether(-14, 20)), {
        dimension: BETA_OVERWORLD, near: { x: -112, y: 33, z: 160 },
    });
});

test("compare-and-replace writes the reciprocal repair once and preserves other pairs", () => {
    const s = store();
    s.links.connect(original, old);
    s.links.connect(alternate, duplicate);
    assert.equal(s.links.knownEndpoints(BETA_OVERWORLD).length, 2);
    assert.equal(s.links.replaceEndpoint(old, original, fresh, (entries) =>
        localBrokenNetherEndpoint(fresh, entries, (frame) => frame.origin.x === old.origin.x ? "broken" : "valid")
            ?.opposite.origin.x === original.origin.x), true);
    assert.equal(s.writes(), 3);
    const afterReload = store(s.raw()).links;
    assert.deepEqual(afterReload.lookup(fresh), original);
    assert.deepEqual(afterReload.lookup(original), fresh);
    assert.deepEqual(afterReload.lookup(alternate), duplicate);
    assert.equal(afterReload.lookup(old), undefined);
});

test("discovered associations cannot overwrite a raced pair or adopt an occupied replacement", () => {
    const s = store();
    s.links.connect(original, old);
    s.links.connect(alternate, duplicate);
    const discovered = s.links.knownEndpoints(BETA_NETHER).find((entry) => entry.frame.origin.x === old.origin.x);
    assert.ok(discovered);
    assert.equal(s.links.replaceEndpoint(discovered.frame, discovered.opposite, duplicate, () => true), false);
    assert.equal(s.links.replaceEndpoint(old, original, fresh, () => false), false);
    assert.equal(s.links.replaceEndpoint(old, original, nether(-14, 18), () => true), true);
    assert.equal(s.links.replaceEndpoint(discovered.frame, discovered.opposite, fresh, () => true), false);
    assert.equal(s.writes(), 3);
    assert.deepEqual(s.links.lookup(duplicate), alternate);
    assert.equal(s.links.lookup(fresh), undefined);
});

test("retained broken and unloaded counterparts are never erased by an attempted inspection", () => {
    const s = store();
    s.links.connect(original, old);
    assert.deepEqual(s.links.inspect(original, () => "broken", true), { kind: "broken" });
    assert.deepEqual(s.links.inspect(original, () => "unavailable", true), { kind: "unavailable" });
    assert.deepEqual(s.links.lookup(old), original);
    assert.equal(s.writes(), 1);
});

test("malformed snapshots fail closed without replacing or erasing saved data", () => {
    for (const raw of ["invalid", "{}", '{"version":1,"links":[{}]}']) {
        const s = store(raw);
        assert.throws(() => s.links.knownEndpoints(BETA_NETHER));
        assert.throws(() => s.links.replaceEndpoint(old, original, fresh, () => true));
        assert.equal(s.raw(), raw);
        assert.equal(s.writes(), 0);
    }
});
