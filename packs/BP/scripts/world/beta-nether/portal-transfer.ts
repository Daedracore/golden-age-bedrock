import { system, world, type Dimension, type Player } from "@minecraft/server";
import { lightPortal, readPortalFrame, type TransferPlayer } from "./portal-controller.js";
import {
    INITIAL_NETHER_PORTAL_RADIUS, canBuildPortal, frameRim, portalChunkBounds, portalSiteInside, portalSites, safeStandingPoint,
} from "./portal-landing.js";
import { type PortalFrame as FrameGeometry } from "./portal-frame.js";
import { BETA_NETHER, BETA_OVERWORLD, portalDestinationFromPoint, type BlockPosition, type PortalDimension, type PortalFrame } from "./portal-routing.js";
import { createPortalStore } from "./world-portal-store.js";
import { type createPortalCatalog } from "./portal-catalog.js";

const PORTAL_LINKS = "goldenrock:beta_nether_portal_links_v1";
const SITE_RADIUS = 19;
const REUSE_RADIUS = 128;
const EXPANDED_NETHER_PORTAL_RADIUS = 2;

export interface PortalRegionOptions {
    readonly existingOnly?: boolean;
    readonly radius?: 1 | 2;
}

/** Hold the destination writable for the entire callback, after finishing its terrain. */
export type WithPortalRegion = <T>(
    dimension: PortalDimension,
    center: BlockPosition,
    work: (target: Dimension) => Promise<T>,
    options?: PortalRegionOptions,
) => Promise<T>;

export type PrepareNetherArrival = (
    dimension: Dimension, stand: BlockPosition, stillInPortal: () => boolean,
    reveal: () => Promise<void>,
) => Promise<boolean>;
type NetherProgress = (point: BlockPosition, radius: number) => number;

function noticeWhileWaiting(player: Player, ready: () => boolean, text: () => string) {
    const update = () => { if (ready()) player.onScreenDisplay.setActionBar(text()); };
    update();
    return system.runInterval(update, 15);
}

function blockAt(d: Dimension, p: BlockPosition) {
    try { return d.getBlock(p); }
    catch { return undefined; }
}

function buildFrame(d: Dimension, frame: PortalFrame) {
    const read = (p: BlockPosition) => blockAt(d, p)?.typeId;
    if (!canBuildPortal(frame, read)) return false;
    const rim = Array.from(frameRim(frame), (p) => blockAt(d, p));
    if (!rim.every((block) => block !== undefined)) return false;
    const undo = rim.map((block) => block.permutation);
    try {
        for (const block of rim) block.setType("minecraft:obsidian");
        if (!lightPortal(d, frame)) throw new Error("Portal aperture refused generation");
        return true;
    } catch (error) {
        for (const [i, block] of rim.entries()) block.setPermutation(undo[i]);
        throw error;
    }
}

async function findSite(
    d: Dimension, hint: BlockPosition, keepSearching: () => boolean,
    inSearchArea: (site: FrameGeometry) => boolean = () => true,
) {
    const read = (p: BlockPosition) => blockAt(d, p)?.typeId;
    let deadline = Date.now() + 4;
    let lastOrigin: BlockPosition | undefined;
    let openingIsAir = false;
    for (const site of portalSites(hint, SITE_RADIUS)) {
        if (inSearchArea(site)) {
            // The generator shares one origin object across its two orientations.
            if (site.origin !== lastOrigin) {
                lastOrigin = site.origin;
                openingIsAir = read(site.origin) === "minecraft:air";
            }
            if (openingIsAir && canBuildPortal(site, read)) return site;
        }
        if (Date.now() >= deadline) {
            if (!keepSearching()) return undefined;
            await system.waitTicks(1);
            deadline = Date.now() + 4;
        }
    }
    return undefined;
}

async function revealArrival(player: Player, d: Dimension, frame: PortalFrame, inOrigin: () => boolean, covered: boolean) {
    if (!inOrigin()) return;
    try {
        player.camera.fade({
            fadeColor: { red: 0, green: 0, blue: 0 },
            fadeTime: { fadeInTime: 0.2, holdTime: covered ? 1.3 : 0.5, fadeOutTime: 0.25 },
        });
        await system.waitTicks(4);
    } catch { /* Camera support is optional; safe arrival is not. */ }

    if (!inOrigin()) return;
    if (readPortalFrame(d, frame) !== "valid") throw new Error("Portal frame is no longer intact");
    const adjacent = safeStandingPoint(frame, (p) => blockAt(d, p)?.typeId);
    // An intact original Overworld frame has an obsidian floor and a clear, non-solid aperture.
    const originalAperture = frame.dimension === BETA_OVERWORLD
        ? { x: frame.origin.x + 0.5, y: frame.origin.y, z: frame.origin.z + 0.5 }
        : undefined;
    const stand = adjacent ?? originalAperture;
    if (!stand ||
        !player.tryTeleport(stand, { dimension: d, checkForBlocks: true })) {
        throw new Error("Portal landing is no longer safe");
    }
    if (covered) await system.waitTicks(25);
}

async function arrive(player: Player, d: Dimension, frame: PortalFrame, inOrigin: () => boolean,
    prepareArrival: PrepareNetherArrival, progress: NetherProgress,
) {
    if (!inOrigin()) return;
    const landing = frame.dimension === BETA_NETHER ? safeStandingPoint(frame, (p) => blockAt(d, p)?.typeId) : undefined;
    if (landing && progress(landing, 2) < 25) {
        const status = () => {
            const count = progress(landing, 2);
            return count < 25 ? "Loading new Beta Nether terrain: " + count + "/25 chunks. First visit only." :
                "Finishing the Beta Nether view... First visit only.";
        };
        const refresh = noticeWhileWaiting(player, inOrigin, status);
        let revealStarted = false;
        try {
            const held = await prepareArrival(d, landing, inOrigin, async () => {
                revealStarted = true;
                await revealArrival(player, d, frame, inOrigin, true);
            });
            if (held) return;
        } catch (error: unknown) {
            if (revealStarted) throw error;
            console.warn("Goldenrock first Nether view: " + String(error));
        } finally { system.clearRun(refresh); }
    }
    await revealArrival(player, d, frame, inOrigin, false);
}


function sameEndpoint(a: PortalFrame, b: PortalFrame) {
    return a.dimension === b.dimension && a.axis === b.axis &&
        a.origin.x === b.origin.x && a.origin.y === b.origin.y && a.origin.z === b.origin.z;
}

export function createBetaTransfer(withRegion: WithPortalRegion, catalog: ReturnType<typeof createPortalCatalog>,
    prepareArrival: PrepareNetherArrival, progress: NetherProgress,
): TransferPlayer {
    const links = createPortalStore(world, PORTAL_LINKS);
    // Serialize travel and construction; recheck contact after waiting.
    let tail: Promise<void> = Promise.resolve();

    return (player, source, entry, inOrigin) => {
        const trip = tail.then(async () => {
            if (!inOrigin()) return;
            const target = portalDestinationFromPoint(source.dimension, entry);
            player.onScreenDisplay.setActionBar(
                source.dimension === BETA_OVERWORLD ? "Preparing the Beta Nether..." : "Preparing the Beta Overworld...",
            );
            catalog.remember(source);
            const partner = links.lookup(source);
            if (partner) catalog.remember(partner);
            const nearby = catalog.nearby(target.dimension, target.near, REUSE_RADIUS);
            if (partner && !nearby.some((frame) => sameEndpoint(frame, partner))) nearby.push(partner);

            let hadUnavailable = false;
            for (const frame of nearby) {
                if (!inOrigin()) return;
                try {
                    const outcome = await withRegion(frame.dimension, frame.origin, async (d) => {
                        const status = readPortalFrame(d, frame);
                        if (status !== "valid") return status;
                        await arrive(player, d, frame, inOrigin, prepareArrival, progress);
                        return "arrived";
                    }, { existingOnly: true });
                    if (outcome === "arrived") return;
                    if (outcome === "unavailable") { hadUnavailable = true; continue; }
                    catalog.forget(frame);
                    if (partner && sameEndpoint(frame, partner)) links.inspect(source, () => "broken");
                } catch (error) {
                    // A frame may be loading or temporarily unsafe; do not place a duplicate beside it.
                    hadUnavailable = true;
                    console.warn("Goldenrock could not reuse a recorded portal: " + String(error));
                }
            }

            if (!inOrigin()) return;
            if (hadUnavailable) throw new Error("Nearby portals could not be verified safe yet");
            const initial = target.dimension === BETA_NETHER
                ? portalChunkBounds(target.near, INITIAL_NETHER_PORTAL_RADIUS)
                : undefined;
            let uncovered = false;
            const tryArea = async (radius: 1 | 2, search: (site: FrameGeometry) => boolean) => {
                const total = (radius * 2 + 1) ** 2;
                const initialStatus = () => target.dimension === BETA_NETHER ?
                    "Loading new Beta Nether terrain: " + progress(target.near, radius) + "/" + total + " chunks. First visit only." :
                    "Preparing the Beta Overworld...";
                const loading = noticeWhileWaiting(player, inOrigin, initialStatus);
                try { return await withRegion(target.dimension, target.near, async (d) => {
                    if (!inOrigin()) return true;
                    const status = radius === INITIAL_NETHER_PORTAL_RADIUS
                        ? "Finding a safe portal exit..." : "Checking nearby caverns for a safe exit...";
                    system.clearRun(loading);
                    player.onScreenDisplay.setActionBar(status);
                    const refresh = system.runInterval(() => {
                        if (inOrigin()) player.onScreenDisplay.setActionBar(status);
                    }, 30);
                    let site;
                    try { site = await findSite(d, target.near, inOrigin, search); }
                    finally { system.clearRun(refresh); }
                    if (!inOrigin()) return true;
                    if (!site) return false;
                    const frame = { ...site, dimension: target.dimension };
                    if (!buildFrame(d, frame)) throw new Error("Portal site changed");
                    catalog.remember(frame);
                    links.connect(source, frame);
                    await arrive(player, d, frame, inOrigin, prepareArrival, progress);
                    return true;
                }, { radius }); }
                finally { system.clearRun(loading); }
            };
            if (await tryArea(INITIAL_NETHER_PORTAL_RADIUS, (site) => {
                if (!initial || portalSiteInside(site, initial)) return true;
                uncovered = true;
                return false;
            })) return;
            if (!inOrigin()) return;
            if (initial && uncovered) {
                const expanded = portalChunkBounds(target.near, EXPANDED_NETHER_PORTAL_RADIUS);
                if (await tryArea(EXPANDED_NETHER_PORTAL_RADIUS,
                    (site) => !portalSiteInside(site, initial) && portalSiteInside(site, expanded))) return;
            }
            if (inOrigin()) throw new Error("No local dry portal site");
        });
        tail = trip.catch(() => undefined);
        return trip;
    };
}
