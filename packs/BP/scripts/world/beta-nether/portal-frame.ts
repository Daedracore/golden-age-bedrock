/** Read-only geometry for Beta's fixed 2×3 portal aperture. */

export type GridPoint = Readonly<{ x: number; y: number; z: number }>;
export type PortalAxis = "x" | "z";

export type PortalFrame = Readonly<{
    /** Lowest aperture cell, at the smaller coordinate on axis. */
    origin: GridPoint;
    axis: PortalAxis;
}>;

export type BlockReader = (point: GridPoint) => string | undefined;

const OBSIDIAN = "minecraft:obsidian";
const AIR = "minecraft:air";

export function framePoint(frame: PortalFrame, across: number, up: number): GridPoint {
    const { x, y, z } = frame.origin;
    return {
        x: x + (frame.axis === "x" ? across : 0),
        y: y + up,
        z: z + (frame.axis === "z" ? across : 0),
    };
}

export function* aperture(frame: PortalFrame): Iterable<GridPoint> {
    for (let across = 0; across < 2; across++) {
        for (let up = 0; up < 3; up++) yield framePoint(frame, across, up);
    }
}

function matchesFrame(frame: PortalFrame, read: BlockReader, allows: (id: string | undefined) => boolean): boolean {
    // Corner blocks are optional. Missing/unloaded reads are never treated as air.
    for (let across = 0; across < 2; across++) {
        if (read(framePoint(frame, across, -1)) !== OBSIDIAN) return false;
        if (read(framePoint(frame, across, 3)) !== OBSIDIAN) return false;
    }
    for (let up = 0; up < 3; up++) {
        if (read(framePoint(frame, -1, up)) !== OBSIDIAN) return false;
        if (read(framePoint(frame, 2, up)) !== OBSIDIAN) return false;
    }
    for (const point of aperture(frame)) {
        if (!allows(read(point))) return false;
    }
    return true;
}

export function isFrame(frame: PortalFrame, read: BlockReader, interior: string): boolean {
    return matchesFrame(frame, read, (id) => id === interior);
}

/** Initial ignition probe: the top face of either of the two floor blocks. */
export function frameAboveFloor(floor: GridPoint, read: BlockReader): PortalFrame | undefined {
    if (read(floor) !== OBSIDIAN) return undefined;
    for (const axis of ["x", "z"] as const) {
        const relative = { origin: floor, axis };
        for (const cell of [0, 1]) {
            const frame = { origin: framePoint(relative, -cell, 1), axis };
            if (isFrame(frame, read, AIR)) return frame;
        }
    }
    return undefined;
}

/** Look for a complete aperture at any of its six cells. */
function frameAroundCell(cell: GridPoint, read: BlockReader, allows: (id: string | undefined) => boolean): PortalFrame | undefined {
    if (!allows(read(cell))) return undefined;
    for (const axis of ["x", "z"] as const) {
        const relative = { origin: cell, axis };
        for (let across = 0; across < 2; across++) {
            for (let up = 0; up < 3; up++) {
                const frame = { origin: framePoint(relative, -across, -up), axis };
                if (matchesFrame(frame, read, allows)) return frame;
            }
        }
    }
    return undefined;
}

export function canRelightFrame(frame: PortalFrame, read: BlockReader, portal: string): boolean {
    return matchesFrame(frame, read, (id) => id === AIR || id === portal);
}

export function frameAroundOpening(cell: GridPoint, read: BlockReader, portal: string): PortalFrame | undefined {
    return frameAroundCell(cell, read, (id) => id === AIR || id === portal);
}

export function litFrameAt(cell: GridPoint, read: BlockReader, interior: string): PortalFrame | undefined {
    return frameAroundCell(cell, read, (id) => id === interior);
}
