import { framePoint, type BlockReader, type GridPoint, type PortalFrame } from "./portal-frame.js";

const AIR = "minecraft:air";
const OBSIDIAN = "minecraft:obsidian";
const NATURAL_FLOOR = new Set([
    "minecraft:netherrack", "minecraft:soul_sand", "minecraft:gravel",
    "minecraft:stone", "minecraft:dirt", "minecraft:grass_block", "minecraft:grass",
    "minecraft:sand", "minecraft:sandstone", "minecraft:cobblestone",
]);
const WALKABLE_FLOOR = new Set([...NATURAL_FLOOR, OBSIDIAN, "minecraft:bedrock"]);

function offsetSide(frame: PortalFrame, across: number, up: number, side: number) {
    const p = framePoint(frame, across, up);
    return {
        x: p.x + (frame.axis === "z" ? side : 0),
        y: p.y,
        z: p.z + (frame.axis === "x" ? side : 0),
    };
}

export function safeStandingPoint(frame: PortalFrame, read: BlockReader): GridPoint | undefined {
    for (const side of [1, -1]) {
        for (let across = 0; across < 2; across++) {
            const foot = offsetSide(frame, across, 0, side);
            if (!WALKABLE_FLOOR.has(read(offsetSide(frame, across, -1, side)) ?? "")) continue;
            if (read(foot) !== AIR || read(offsetSide(frame, across, 1, side)) !== AIR) continue;
            return { x: foot.x + 0.5, y: foot.y, z: foot.z + 0.5 };
        }
    }
    return undefined;
}

/** Never clear an existing block to make headroom or replace a player block in the frame walls. */
export function canBuildPortal(frame: PortalFrame, read: BlockReader): boolean {
    if (!safeStandingPoint(frame, read)) return false;
    for (let across = -1; across <= 2; across++) {
        const bottom = read(framePoint(frame, across, -1));
        if (bottom !== AIR && !NATURAL_FLOOR.has(bottom ?? "") && bottom !== OBSIDIAN) return false;
        for (let up = 0; up <= 3; up++) {
            if (read(framePoint(frame, across, up)) !== AIR) return false;
        }
    }
    return true;
}

/** Cells for a generated frame, including corners. Never applied unless validated first. */
export function* frameRim(frame: PortalFrame): Iterable<GridPoint> {
    for (let across = -1; across <= 2; across++) {
        yield framePoint(frame, across, -1);
        yield framePoint(frame, across, 3);
    }
    for (let up = 0; up < 3; up++) {
        yield framePoint(frame, -1, up);
        yield framePoint(frame, 2, up);
    }
}

/** Yield local candidates so the engine can pause the search between ticks. */
export function* portalSites(hint: GridPoint, horizontalRadius: number): Iterable<PortalFrame> {
    const centerY = Math.max(2, Math.min(123, hint.y));
    for (let radius = 0; radius <= horizontalRadius; radius++) {
        for (let altitude = 0; altitude <= 121; altitude++) {
            const samples = altitude === 0 ? [centerY] : [centerY - altitude, centerY + altitude];
            for (const y of samples) {
                if (y < 2 || y > 123) continue;
                for (let dx = -radius; dx <= radius; dx++) {
                    for (let dz = -radius; dz <= radius; dz++) {
                        if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
                        const origin = { x: hint.x + dx, y, z: hint.z + dz };
                        yield { origin, axis: "x" };
                        yield { origin, axis: "z" };
                    }
                }
            }
        }
    }
}
