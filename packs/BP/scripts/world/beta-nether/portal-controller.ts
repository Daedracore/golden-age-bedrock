import {
    BlockPermutation, Direction, GameMode, system, world,
    type Dimension, type Player,
} from "@minecraft/server";
import { advancePortalContact, CLEAR, type PortalContact } from "./portal-contact.js";
import { aperture, canRelightFrame, frameAroundOpening, isFrame, litFrameAt, type GridPoint } from "./portal-frame.js";
import { BETA_NETHER, BETA_OVERWORLD, type PortalDimension, type PortalFrame } from "./portal-routing.js";

export const BETA_PORTAL_BLOCK = "goldenrock:beta_portal";
const DWELL_SURVIVAL_TICKS = 80;

const offsets: Readonly<Record<Direction, GridPoint>> = {
    [Direction.East]: { x: 1, y: 0, z: 0 },
    [Direction.West]: { x: -1, y: 0, z: 0 },
    [Direction.Up]: { x: 0, y: 1, z: 0 },
    [Direction.Down]: { x: 0, y: -1, z: 0 },
    [Direction.South]: { x: 0, y: 0, z: 1 },
    [Direction.North]: { x: 0, y: 0, z: -1 },
};

function isBetaDimension(id: string): id is PortalDimension {
    return id === BETA_OVERWORLD || id === BETA_NETHER;
}

function blockAt(dimension: Dimension, point: GridPoint) {
    try { return dimension.getBlock(point); }
    catch { return undefined; }
}

export function readPortalFrame(dimension: Dimension, frame: PortalFrame) {
    let unavailable = false;
    const intact = isFrame(frame, (point) => {
        const block = blockAt(dimension, point);
        if (!block) unavailable = true;
        return block?.typeId;
    }, BETA_PORTAL_BLOCK);
    return intact ? "valid" : unavailable ? "unavailable" : "broken";
}

/** Repair only an intact obsidian frame with empty or matching portal cells. */
export function lightPortal(dimension: Dimension, frame: PortalFrame) {
    const read = (point: GridPoint) => blockAt(dimension, point)?.typeId;
    if (!canRelightFrame(frame, read, BETA_PORTAL_BLOCK)) return false;
    const cells = Array.from(aperture(frame), (point) => blockAt(dimension, point));
    if (!cells.every((block) => block !== undefined)) return false;
    if (cells.some((block) => block.typeId === BETA_PORTAL_BLOCK &&
        !block.permutation.matches(BETA_PORTAL_BLOCK, { "goldenrock:portal_axis": frame.axis }))) return false;
    const previous = cells.map((block) => block.permutation);
    const permutation = BlockPermutation.resolve(BETA_PORTAL_BLOCK, { "goldenrock:portal_axis": frame.axis });
    let changed = 0;
    try {
        for (const block of cells) {
            block.setPermutation(permutation);
            changed++;
        }
        return true;
    } catch (error) {
        for (let i = 0; i < changed; i++) cells[i].setPermutation(previous[i]);
        throw error;
    }
}

function affectedApertures(dimension: Dimension, impacted: ReadonlyArray<GridPoint>) {
    const dimensionId = dimension.id;
    const unique = new Map<string, PortalFrame>();
    if (!isBetaDimension(dimensionId)) return unique;
    const read = (point: GridPoint) => blockAt(dimension, point)?.typeId;
    for (const point of impacted) {
        const shape = litFrameAt(point, read, BETA_PORTAL_BLOCK);
        if (!shape) continue;
        const frame = { ...shape, dimension: dimensionId };
        unique.set(key(frame), frame);
    }
    return unique;
}

function clearDamagedFrame(dimension: Dimension, frame: PortalFrame) {
    if (readPortalFrame(dimension, frame) !== "broken") return false;
    let removed = false;
    for (const point of aperture(frame)) {
        const block = blockAt(dimension, point);
        if (block?.typeId !== BETA_PORTAL_BLOCK ||
            !block.permutation.matches(BETA_PORTAL_BLOCK, { "goldenrock:portal_axis": frame.axis })) continue;
        block.setType("minecraft:air");
        removed = true;
    }
    return removed;
}

function key(frame: PortalFrame) {
    const { origin, axis, dimension } = frame;
    return `${dimension}:${origin.x}:${origin.y}:${origin.z}:${axis}`;
}

function currentPortal(player: Player): PortalFrame | null | undefined {
    const dimension = player.dimension;
    if (!isBetaDimension(dimension.id)) return null;
    const p = player.location;
    const cell = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
    const hit = blockAt(dimension, cell);
    if (!hit) return undefined;
    if (hit.typeId !== BETA_PORTAL_BLOCK) return null;
    let unavailable = false;
    const frame = litFrameAt(cell, (point) => {
        const block = blockAt(dimension, point);
        if (!block) unavailable = true;
        return block?.typeId;
    }, BETA_PORTAL_BLOCK);
    if (!frame) return unavailable ? undefined : null;
    return { ...frame, dimension: dimension.id };
}

export type TransferPlayer = (
    player: Player,
    origin: PortalFrame,
    entry: GridPoint,
    stillInOrigin: () => boolean,
) => Promise<void>;

type ActiveTrip = { source: PortalFrame; key: string; cancelled: boolean };
type Session = { contact: PortalContact; entry?: GridPoint; trip?: ActiveTrip };

export function installBetaPortalController(
    transferPlayer: TransferPlayer,
    rememberPortal: (frame: PortalFrame) => void,
    onIgnition: (frame: PortalFrame) => void = () => undefined,
) {
    const sessions = new Map<string, Session>();
    world.afterEvents.playerLeave.subscribe(({ playerId }) => { sessions.delete(playerId); });

    world.beforeEvents.playerBreakBlock.subscribe((event) => {
        const { block, player } = event;
        const dimension = player.dimension;
        if (event.cancel || block.typeId !== "minecraft:obsidian" || !isBetaDimension(dimension.id)) return;
        const edge = block.location;
        const neighbors = Object.values(offsets).map(({ x, y, z }) =>
            ({ x: edge.x + x, y: edge.y + y, z: edge.z + z }));
        const frames = affectedApertures(dimension, neighbors);
        if (frames.size === 0) return;
        system.run(() => {
            for (const frame of frames.values()) {
                try {
                    if (clearDamagedFrame(dimension, frame)) {
                        const { x, y, z } = frame.origin;
                        dimension.playSound("random.glass", { x: x + 0.5, y: y + 1.5, z: z + 0.5 });
                    }
                } catch (error) { console.warn("Goldenrock portal break cleanup: " + String(error)); }
            }
        });
    });

    world.beforeEvents.explosion.subscribe((event) => {
        const dimension = event.dimension;
        if (!isBetaDimension(dimension.id)) return;
        const positions = event.getImpactedBlocks()
            .filter((block) => block.typeId === BETA_PORTAL_BLOCK)
            .map((block) => block.location);
        const frames = affectedApertures(dimension, positions);
        if (frames.size === 0) return;
        system.run(() => {
            for (const frame of frames.values()) {
                try { clearDamagedFrame(dimension, frame); }
                catch (error) { console.warn("Goldenrock portal cleanup: " + String(error)); }
            }
        });
    });

    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
        const { player, block, blockFace, itemStack } = event;
        const dimension = player.dimension;
        const dimensionId = dimension.id;
        if (event.cancel || itemStack?.typeId !== "minecraft:flint_and_steel" ||
            block.typeId !== "minecraft:obsidian" || !isBetaDimension(dimensionId)) return;
        const { x, y, z } = block.location;
        const delta = offsets[blockFace];
        const opening = { x: x + delta.x, y: y + delta.y, z: z + delta.z };
        const frame = frameAroundOpening(opening, (point) => blockAt(dimension, point)?.typeId, BETA_PORTAL_BLOCK);
        if (!frame) return;
        event.cancel = true;
        system.run(() => {
            if (!player.isValid || player.dimension.id !== dimensionId) return;
            const endpoint = { ...frame, dimension: dimensionId };
            try {
                if (lightPortal(dimension, endpoint)) {
                    rememberPortal(endpoint);
                    onIgnition(endpoint);
                }
            }
            catch (error) { console.warn("Goldenrock could not light the Beta portal: " + String(error)); }
        });
    });

    system.runInterval(() => {
        for (const player of world.getAllPlayers()) {
            let session = sessions.get(player.id);
            const pending = session?.trip;
            if (pending && session) {
                // A successful cross-dimension trip can still be releasing its lease.
                if (!pending.cancelled && player.dimension.id === pending.source.dimension) {
                    const frame = currentPortal(player);
                    if (frame !== undefined && (frame === null || key(frame) !== pending.key)) {
                        pending.cancelled = true;
                        session.contact = CLEAR;
                        session.entry = undefined;
                    }
                } else if (player.dimension.id !== pending.source.dimension && currentPortal(player) === null) {
                    // A covered arrival can confirm clear ground before its lease releases.
                    session.contact = CLEAR;
                    session.entry = undefined;
                }
                continue;
            }
            const frame = currentPortal(player);
            if (frame === undefined || (!session && frame === null)) continue;
            if (!session) {
                session = { contact: CLEAR };
                sessions.set(player.id, session);
            }
            const ticks = player.getGameMode() === GameMode.Creative ? 0 : DWELL_SURVIVAL_TICKS;
            const frameKey = frame === null ? null : key(frame);
            const previous = session.contact;
            const step = advancePortalContact(previous, frameKey, system.currentTick, ticks);
            if (frame && previous.kind !== "locked" &&
                (previous.kind !== "dwelling" || previous.frameKey !== frameKey)) {
                session.entry = { ...player.location };
            }
            if (!frame) session.entry = undefined;
            session.contact = step.state;
            if (!step.travel || !frame) continue;
            const active = session;
            const trip: ActiveTrip = { source: frame, key: key(frame), cancelled: false };
            active.trip = trip;
            const stillInOrigin = () => {
                if (trip.cancelled || !player.isValid || sessions.get(player.id) !== active) return false;
                const current = currentPortal(player);
                return !!current && key(current) === trip.key;
            };
            void transferPlayer(player, frame, session.entry ?? frame.origin, stillInOrigin)
                .catch((error: unknown) => {
                    if (stillInOrigin()) player.onScreenDisplay.setActionBar("Could not open a safe way through. Step out and try again.");
                    console.warn("Goldenrock Beta portal transfer did not finish: " + String(error));
                })
                .finally(() => { active.trip = undefined; });
        }
    }, 1);
}
