import assert from "node:assert/strict";
import { test } from "node:test";
import { PortalLinks } from "../../packs/BP/scripts/world/beta-nether/portal-links.js";
import { BETA_OVERWORLD, BETA_NETHER, type PortalFrame } from "../../packs/BP/scripts/world/beta-nether/portal-routing.js";
import { createPortalStore } from "../../packs/BP/scripts/world/beta-nether/world-portal-store.js";

const a: PortalFrame = { dimension: BETA_OVERWORLD, origin: { x: -129, y: 81, z: 137 }, axis: "x" };
const b: PortalFrame = { dimension: BETA_NETHER, origin: { x: -13, y: 40, z: 11 }, axis: "x" };
const c: PortalFrame = { dimension: BETA_OVERWORLD, origin: { x: 257, y: 81, z: 249 }, axis: "x" };
const d: PortalFrame = { dimension: BETA_NETHER, origin: { x: 32, y: 51, z: 31 }, axis: "x" };

test("reciprocal records are canonical and cannot hijack an occupied endpoint", () => {
  const slots = PortalLinks.decode(undefined);
  assert.equal(slots.pair(b, a), true);
  assert.equal(slots.pair(a, b), false);
  slots.pair(c, d);
  assert.throws(() => slots.pair(a, d), /already linked/);
  assert.throws(() => slots.pair(a, c), /different Beta dimensions/);
  const reopened = PortalLinks.decode(slots.encode());
  assert.deepEqual(reopened.partner(a), b);
  assert.deepEqual(reopened.partner(b), a);
  assert.deepEqual(reopened.partner(c), d);
  assert.deepEqual(reopened.partner(d), c);
  assert.equal(reopened.encode(), slots.encode());
});

test("reject corrupt storage, wrong versions, duplicates and malformed frame axes or coordinates", () => {
  const encode = (links: unknown[]) => JSON.stringify({ version: 1, links });
  const entry = { overworld: a, nether: b };
  assert.throws(() => PortalLinks.decode("{broken"), /Malformed/);
  assert.throws(() => PortalLinks.decode(1), /Invalid/);
  assert.throws(() => PortalLinks.decode(JSON.stringify({ version: 2, links: [] })), /schema/);
  assert.throws(() => PortalLinks.decode(encode([entry, entry])), /already linked/);
  assert.throws(() => PortalLinks.decode(encode([{ overworld: b, nether: a }])), /out of order/);
  assert.throws(() => PortalLinks.decode(encode([{ ...entry, nether: { ...b, axis: "north" } }])), /Invalid portal frame/);
  assert.throws(() => PortalLinks.decode(encode([{ ...entry, nether: { ...b, origin: { ...b.origin, x: -13.5 } } }])),
    /Invalid portal coordinates/);
});

test("unwritable/unloaded endpoints do not delete anything; loaded break clears just its reciprocal pair", () => {
  const properties = new Map<string, string>();
  const storage = {
    getDynamicProperty: (key: string) => properties.get(key),
    setDynamicProperty: (key: string, value: string) => { properties.set(key, value); },
  };
  const key = "fixture:links", store = createPortalStore(storage, key);
  store.connect(a, b);
  store.connect(c, d);
  const saved = properties.get(key);
  assert.deepEqual(store.inspect(a, () => "unavailable"), { kind: "unavailable" });
  assert.equal(properties.get(key), saved);
  assert.deepEqual(store.inspect(a, () => "broken"), { kind: "broken" });
  assert.deepEqual(store.inspect(a, () => "valid"), { kind: "missing" });
  assert.deepEqual(store.inspect(b, () => "valid"), { kind: "missing" });
  assert.deepEqual(store.inspect(c, () => "valid"), { kind: "ready", frame: d });
  assert.deepEqual(store.inspect(d, () => "valid"), { kind: "ready", frame: c });
  properties.set(key, "{broken");
  assert.throws(() => store.connect(a, b), /Malformed/);
  assert.equal(properties.get(key), "{broken");
});
