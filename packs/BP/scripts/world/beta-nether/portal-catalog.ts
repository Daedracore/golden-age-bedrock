import { type GridPoint } from "./portal-frame.js";
import { type PortalDimension, type PortalFrame } from "./portal-routing.js";
import { type WorldPropertyStorage } from "./world-portal-store.js";

const BUCKET_SIZE = 64;
const MAX_BYTES = 30_000;
const MAX_SEARCH_RADIUS = 128;
type BucketFrame = readonly [x: number, y: number, z: number, axis: "x" | "z"];

const bucketFor = (value: number) => Math.floor(value / BUCKET_SIZE);
const bucketKey = (dimension: PortalDimension, x: number, z: number) =>
    `goldenrock:portal_catalog_v1:${dimension}:${x}:${z}`;
const same = (a: BucketFrame, b: BucketFrame) => a.every((cell, i) => cell === b[i]);

function isRow(value: unknown): value is BucketFrame {
    if (!Array.isArray(value) || value.length !== 4) return false;
    const raw: readonly unknown[] = value;
    const [x, y, z, axis] = raw;
    return Number.isSafeInteger(x) && typeof y === "number" && Number.isSafeInteger(y) &&
        y >= 1 && y <= 124 && Number.isSafeInteger(z) && (axis === "x" || axis === "z");
}

function within(value: number, min: number, max: number) {
    return Math.max(min - value, 0, value - max);
}

function apertureDistance(target: GridPoint, frame: PortalFrame) {
    const { x, y, z } = frame.origin;
    return {
        x: within(target.x, x, x + (frame.axis === "x" ? 1 : 0)),
        y: within(target.y, y, y + 2),
        z: within(target.z, z, z + (frame.axis === "z" ? 1 : 0)),
    };
}

function compareFrames(a: PortalFrame, b: PortalFrame, target: GridPoint) {
    const dist2 = (frame: PortalFrame) => {
        const delta = apertureDistance(target, frame);
        return delta.x * delta.x + delta.y * delta.y + delta.z * delta.z;
    };
    return dist2(a) - dist2(b) || a.origin.x - b.origin.x || a.origin.y - b.origin.y ||
        a.origin.z - b.origin.z || (a.axis === b.axis ? 0 : a.axis === "x" ? -1 : 1);
}

export function createPortalCatalog(storage: WorldPropertyStorage) {
    function read(d: PortalDimension, rx: number, rz: number): BucketFrame[] {
        const raw = storage.getDynamicProperty(bucketKey(d, rx, rz));
        if (raw === undefined) return [];
        if (typeof raw !== "string" || raw.length > MAX_BYTES) throw new Error("Malformed portal catalog bucket");
        const rows: unknown = JSON.parse(raw);
        if (!Array.isArray(rows) || !rows.every(isRow) ||
            rows.some(([x, , z]) => bucketFor(x) !== rx || bucketFor(z) !== rz)) {
            throw new Error("Invalid portal catalog entries");
        }
        return rows;
    }

    function update(frame: PortalFrame, operation: (rows: BucketFrame[], row: BucketFrame) => BucketFrame[]) {
        const { dimension, origin: { x, y, z }, axis } = frame;
        const row = [x, y, z, axis] as const;
        if (!isRow(row)) throw new RangeError("Invalid portal catalog entry");
        const rx = bucketFor(x), rz = bucketFor(z);
        const old = read(dimension, rx, rz);
        const updated = operation(old, row);
        if (old === updated) return;
        const raw = JSON.stringify(updated);
        if (raw.length > MAX_BYTES) throw new Error("Too many portal records in this area");
        storage.setDynamicProperty(bucketKey(dimension, rx, rz), raw);
    }

    return {
        remember: (frame: PortalFrame) => {
            update(frame, (rows, candidate) => rows.some((row) => same(row, candidate)) ? rows : [...rows, candidate]);
        },
        forget(frame: PortalFrame) {
            update(frame, (rows, candidate) => rows.some((row) => same(row, candidate))
                ? rows.filter((row) => !same(row, candidate)) : rows);
        },
        // Index coordinates are advisory; the caller must verify candidates in loaded terrain.
        nearby(dimension: PortalDimension, target: GridPoint, radius: number): PortalFrame[] {
            if (!Number.isInteger(radius) || radius < 0 || radius > MAX_SEARCH_RADIUS) {
                throw new RangeError("Invalid portal search radius");
            }
            const candidates: PortalFrame[] = [];
            for (let rx = bucketFor(target.x - radius - 1); rx <= bucketFor(target.x + radius); rx++) {
                for (let rz = bucketFor(target.z - radius - 1); rz <= bucketFor(target.z + radius); rz++) {
                    for (const [x, y, z, axis] of read(dimension, rx, rz)) {
                        const frame = { dimension, axis, origin: { x, y, z } };
                        const delta = apertureDistance(target, frame);
                        if (delta.x <= radius && delta.z <= radius) candidates.push(frame);
                    }
                }
            }
            return candidates.sort((a, b) => compareFrames(a, b, target));
        },
    };
}
