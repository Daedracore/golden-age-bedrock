export interface FrontierPoint { readonly x: number; readonly y: number; readonly z: number }

export function persistentFrontierPoint(value: unknown): FrontierPoint | undefined {
    if (typeof value !== "string" || value.length > 120) return undefined;
    try {
        const p: unknown = JSON.parse(value);
        if (typeof p !== "object" || p === null || !("x" in p) || !("y" in p) || !("z" in p)) return undefined;
        const { x, y, z } = p;
        if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number" ||
            !Number.isFinite(x) || !Number.isInteger(y) || !Number.isFinite(z) ||
            Math.abs(x) > 30_000_000 || Math.abs(z) > 30_000_000 || y < 1 || y > 126) return undefined;
        return { x, y, z };
    } catch { return undefined; }
}

/** Only the generation boundary triggers recovery, not hazards in finished terrain. */
export function needsFrontierRecovery(chunkFinished: boolean, location: FrontierPoint) {
    return !chunkFinished || location.y < 0;
}

/** Pick a teleportable position relative to the actual footing, off chunk seams. */
export function normalizedFrontierFoot(p: FrontierPoint): FrontierPoint {
    return { x: Math.floor(p.x) + .5, y: Math.ceil(p.y - .0001), z: Math.floor(p.z) + .5 };
}

export function* frontierFallbacks(
    recent: FrontierPoint | undefined,
    saved: FrontierPoint | undefined,
    isReadyAndDry: (point: FrontierPoint) => boolean,
) {
    if (recent && isReadyAndDry(recent)) yield recent;
    if (saved && (!recent || saved.x !== recent.x || saved.y !== recent.y || saved.z !== recent.z) &&
        isReadyAndDry(saved)) yield saved;
}
